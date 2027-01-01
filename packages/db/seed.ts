// Adds a few models to an empty database. Safe to run again.
import { prisma } from "./index";

const MODELS = [
  { slug: "demo/echo", name: "Demo Echo", company: "Demo", website: "http://localhost", provider: "Demo", input: 1, output: 1 },
  { slug: "openai/gpt-4o-mini", name: "GPT-4o mini", company: "OpenAI", website: "https://openai.com", provider: "OpenAI", input: 1, output: 4 },
  { slug: "anthropic/claude-sonnet-5-6", name: "Claude Sonnet 5.6", company: "Anthropic", website: "https://anthropic.com", provider: "Claude API", input: 3, output: 15 },
  { slug: "google/gemini-2.5-flash", name: "Gemini 2.5 Flash", company: "Google", website: "https://ai.google.dev", provider: "Google API", input: 1, output: 4 },
];

for (const m of MODELS) {
  if (await prisma.model.findFirst({ where: { slug: m.slug } })) continue;

  const company = await prisma.company.findFirst({ where: { name: m.company } })
    ?? await prisma.company.create({ data: { name: m.company, website: m.website } });
  const provider = await prisma.provider.findFirst({ where: { name: m.provider } })
    ?? await prisma.provider.create({ data: { name: m.provider, website: m.website } });

  await prisma.model.create({
    data: {
      name: m.name,
      slug: m.slug,
      companyId: company.id,
      modelProviderMappings: {
        create: { providerId: provider.id, inputTokenCost: m.input, outputTokenCost: m.output }
      }
    }
  });
  console.log(`Added ${m.slug}`);
}

await prisma.$disconnect();
