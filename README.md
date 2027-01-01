# OneAPI

One API for OpenAI, Claude and Gemini models. You send the same request for every model, and OneAPI picks the provider, counts the tokens, charges credits and logs the call.

It works with the OpenAI SDK for text chat: change the base URL and the key, keep your code.

![tests](https://github.com/ADITYABHURAN/OneAPI/actions/workflows/test.yml/badge.svg)

## Try it without any API keys

The `demo/echo` model answers locally, so you can test the whole flow for free. You need [Bun](https://bun.sh) 1.3+ and Docker.

```bash
git clone https://github.com/ADITYABHURAN/OneAPI.git
cd OneAPI
bun install
docker run --name oneapi-db -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=openrouter -p 127.0.0.1:5432:5432 -d postgres:16
```

Create `.env` in the root, `packages/db`, `apps/api-backend` and `apps/primary-backend`:

```env
DATABASE_URL="postgresql://postgres@localhost:5432/openrouter"
JWT_SECRET="any-long-random-text"
```

Then set up the database and start everything:

```bash
cd packages/db && bunx prisma generate && bunx prisma migrate deploy && bun run seed
cd ../.. && bun run dev
```

Open http://localhost:3001, sign up, create an API key and call the gateway:

```ts
import OpenAI from "openai";

const client = new OpenAI({ baseURL: "http://localhost:4000/api/v1", apiKey: "sk-or-v1-..." });

const reply = await client.chat.completions.create({
  model: "demo/echo", // or "anthropic/claude-sonnet-5-6"
  messages: [{ role: "user", content: "Hello!" }],
});
```

For real models, add `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `GOOGLE_API_KEY` to `apps/api-backend/.env`.

## How a request works

1. Check the API key and the credit balance.
2. Find every provider that serves the model and try them in random order.
3. If one fails, try the next. Failed calls cost nothing.
4. Charge credits, rounded up, and save the prompt, the answer and the token counts, all in one transaction.

| App | Port | Job |
|---|---|---|
| `apps/dashboard-frontend` | 3001 | React dashboard for keys and credits |
| `apps/primary-backend` | 3000 | Sign-up, API keys, credits |
| `apps/api-backend` | 4000 | The gateway |
| `packages/db` | | Prisma schema, migrations and seed data |

Built with Bun, Elysia, React, Prisma, PostgreSQL and Turborepo.

## Tests

They run against a real PostgreSQL database and never call a paid provider. They clear the database first, so use a spare one.

```bash
cd apps/api-backend && bun test
```

They cover charging, logging, switching providers after a failure, the OpenAI SDK, and bad keys, models and requests.

## Limits

- Text chat only. No streaming, images or tool calls.
- "Add credits" is a demo button. No payment is taken.
- The seeded prices are examples, not the providers' real prices.
- Requests sent at the same moment can spend slightly more than the balance.

## License

MIT
