import bearer from "@elysiajs/bearer";
import { prisma } from "db";
import { Elysia } from "elysia";
import { Conversation } from "./types";
import { Gemini } from "./llms/Gemini";
import { OpenAi } from "./llms/OpenAi";
import { Claude } from "./llms/Claude";
import { Demo } from "./llms/Demo";
import { BaseLlm } from "./llms/Base";

// Keys are Provider.name in the database
const LLMS: Record<string, typeof BaseLlm> = {
  "Google API": Gemini,
  "Google Vertex": Gemini,
  "OpenAI": OpenAi,
  "Claude API": Claude,
  "Demo": Demo
};

// The error shape the OpenAI SDK expects
const error = (message: string) => ({ error: { message } });

const shuffle = <T>(items: T[]) =>
  items.map(item => ({ item, order: Math.random() })).sort((a, b) => a.order - b.order).map(({ item }) => item);

export const app = new Elysia()
.use(bearer())
.post("/api/v1/chat/completions", async ({ status, bearer: apiKey, body }) => {
  if (!apiKey) {
    return status(401, error("Missing api key"))
  }

  if (body.stream) {
    return status(400, error("Streaming is not supported"))
  }

  const apiKeyDb = await prisma.apiKey.findFirst({
    where: {
      apiKey,
      disabled: false,
      deleted: false
    },
    select: {
      id: true,
      user: { select: { id: true, credits: true } }
    }
  })

  if (!apiKeyDb) {
    return status(401, error("Invalid api key"))
  }

  // shortcut: requests sent at the same time can overspend, reserve credits up front if they become real money
  if (apiKeyDb.user.credits <= 0) {
    return status(402, error("You don't have enough credits"))
  }

  const mappings = await prisma.modelProviderMapping.findMany({
    where: {
      model: { slug: body.model }
    },
    include: {
      provider: true
    }
  })

  if (!mappings.length) {
    return status(404, error(`Model ${body.model} is not supported`))
  }

  const providerModelName = body.model.slice(body.model.indexOf("/") + 1);

  for (const mapping of shuffle(mappings)) {
    const llm = LLMS[mapping.provider.name];
    if (!llm) continue;

    let response;
    try {
      response = await llm.chat(providerModelName, body.messages);
    } catch (e) {
      console.error(`${mapping.provider.name} failed for ${body.model}:`, e instanceof Error ? e.message : e);
      continue;
    }

    // Credits are whole numbers in the database, so round up
    const creditsUsed = Math.ceil(
      (response.inputTokensConsumed * mapping.inputTokenCost + response.outputTokensConsumed * mapping.outputTokenCost) / 10
    );

    const [, , conversation] = await prisma.$transaction([
      prisma.user.update({
        where: { id: apiKeyDb.user.id },
        data: { credits: { decrement: creditsUsed } }
      }),
      prisma.apiKey.update({
        where: { id: apiKeyDb.id },
        data: { creditsConsumed: { increment: creditsUsed }, lastUsed: new Date() }
      }),
      prisma.conversation.create({
        data: {
          userId: apiKeyDb.user.id,
          apiKeyId: apiKeyDb.id,
          modelProviderMappingId: mapping.id,
          input: JSON.stringify(body.messages),
          output: response.content,
          inputTokenCount: response.inputTokensConsumed,
          outputTokenCount: response.outputTokensConsumed
        }
      })
    ]);

    return {
      id: `chatcmpl-${conversation.id}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: body.model,
      choices: [{
        index: 0,
        message: { role: "assistant", content: response.content },
        finish_reason: "stop"
      }],
      usage: {
        prompt_tokens: response.inputTokensConsumed,
        completion_tokens: response.outputTokensConsumed,
        total_tokens: response.inputTokensConsumed + response.outputTokensConsumed
      }
    };
  }

  return status(502, error("Every provider for this model failed"))
}, {
  body: Conversation
});
