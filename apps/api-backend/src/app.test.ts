// Needs a migrated, empty database in DATABASE_URL. Calls no real provider.
import { beforeEach, expect, spyOn, test } from "bun:test";
import OpenAI from "openai";
import { prisma } from "db";
import { app } from "./app";
import { OpenAi } from "./llms/OpenAi";
import { Claude } from "./llms/Claude";

if (!/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("These tests clear the database, so they only run against localhost");
}

const KEY = "sk-or-v1-test";
const ask = (body: object, key: string | null = KEY) => app.handle(new Request("http://localhost/api/v1/chat/completions", {
  method: "POST",
  headers: { "Content-Type": "application/json", ...(key && { Authorization: `Bearer ${key}` }) },
  body: JSON.stringify({ model: "demo/echo", messages: [{ role: "user", content: "hello there" }], ...body })
}));
const user = () => prisma.user.findFirstOrThrow({ include: { apiKeys: true, conversations: true } });

beforeEach(async () => {
  await prisma.conversation.deleteMany();
  await prisma.apiKey.deleteMany();
  await prisma.onrampTransaction.deleteMany();
  await prisma.user.deleteMany();
  await prisma.modelProviderMapping.deleteMany();
  await prisma.model.deleteMany();
  await prisma.provider.deleteMany();
  await prisma.company.deleteMany();

  await prisma.user.create({ data: { email: "a@b.c", password: "x", credits: 100, apiKeys: { create: { name: "k", apiKey: KEY } } } });
  const company = await prisma.company.create({ data: { name: "c", website: "w" } });
  const add = async (slug: string, ...names: string[]) => {
    const model = await prisma.model.create({ data: { name: slug, slug, companyId: company.id } });
    for (const name of names) {
      const provider = await prisma.provider.create({ data: { name, website: "w" } });
      await prisma.modelProviderMapping.create({ data: { modelId: model.id, providerId: provider.id, inputTokenCost: 1, outputTokenCost: 1 } });
    }
  };
  await add("demo/echo", "Demo");
  await add("x/two-providers", "OpenAI", "Claude API");
});

test("answers, charges whole credits and logs the request", async () => {
  const res = await ask({});
  expect(res.status).toBe(200);
  const json = await res.json();
  expect(json.choices[0].message).toEqual({ role: "assistant", content: "Demo reply to: hello there" });
  expect(json.usage).toEqual({ prompt_tokens: 2, completion_tokens: 5, total_tokens: 7 });

  const u = await user();
  expect(u.credits).toBe(99); // 7 tokens / 10, rounded up
  expect(u.apiKeys[0]!.creditsConsumed).toBe(1);
  expect(u.apiKeys[0]!.lastUsed).not.toBeNull();
  expect(u.conversations).toHaveLength(1);
});

test("works with the OpenAI SDK", async () => {
  const client = new OpenAI({
    apiKey: KEY,
    baseURL: "http://localhost/api/v1",
    fetch: (url, init) => app.handle(new Request(url as string, init as RequestInit))
  });
  const reply = await client.chat.completions.create({ model: "demo/echo", messages: [{ role: "system", content: "be kind" }, { role: "user", content: "hi" }] });
  expect(reply.choices[0]!.message.content).toBe("Demo reply to: hi");
});

test("moves to the next provider when one fails", async () => {
  const openai = spyOn(OpenAi, "chat").mockRejectedValue(new Error("down"));
  const claude = spyOn(Claude, "chat").mockResolvedValue({ content: "ok", inputTokensConsumed: 1, outputTokensConsumed: 1 });
  for (let i = 0; i < 10; i++) expect((await ask({ model: "x/two-providers" })).status).toBe(200);
  expect(openai).toHaveBeenCalled();

  claude.mockRejectedValue(new Error("down"));
  const before = (await user()).credits;
  expect((await ask({ model: "x/two-providers" })).status).toBe(502);
  expect((await user()).credits).toBe(before); // failures are free
  openai.mockRestore();
  claude.mockRestore();
});

test("refuses bad requests", async () => {
  expect((await ask({}, null)).status).toBe(401);
  expect((await ask({}, "wrong")).status).toBe(401);
  expect((await ask({ model: "no/such" })).status).toBe(404);
  expect((await ask({ stream: true })).status).toBe(400);
  expect((await ask({ messages: [] })).status).toBe(422);

  await prisma.user.updateMany({ data: { credits: 0 } });
  expect((await ask({})).status).toBe(402);

  await prisma.apiKey.updateMany({ data: { disabled: true } });
  expect((await ask({})).status).toBe(401);
});
