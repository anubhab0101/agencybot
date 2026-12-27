# AgencyBot

AgencyBot is a multi-tenant customer engagement platform for WhatsApp and Instagram. The workspace contains a Next.js admin dashboard, a NestJS API, shared TypeScript packages, a Prisma/TiDB database schema, and a BullMQ-backed AI message processor.

## Workspace

- `apps/web` — Next.js 15 dashboard
- `apps/api` — NestJS 11 REST and Socket.IO API, webhook handlers, and queue worker
- `packages/database` — canonical Prisma schema and seed script
- `packages/shared` — shared types and utilities
- `packages/ai-engine` — NVIDIA NIM client, RAG retrieval, prompts, and tool execution

The API and database package share the single canonical Prisma schema at `packages/database/prisma/schema.prisma`.

## Requirements

- Node.js 20 or later
- pnpm 9 or later
- MySQL/TiDB compatible database
- Redis for BullMQ and rate limiting
- NVIDIA NIM credentials for AI generation
- Evolution API credentials for WhatsApp pairing and delivery
- Meta app credentials for Instagram webhook verification and delivery

## Local development

```powershell
pnpm install
Copy-Item .env.example .env
pnpm prisma:generate
pnpm db:push
pnpm dev
```

The dashboard listens on `http://localhost:3000`; the API listens on `http://localhost:3001`. Set `DATABASE_URL`, `REDIS_URL`, and provider credentials in `.env` before using those integrations. Use `NEXT_PUBLIC_DEMO_MODE=true` only when you intentionally want the sample dashboard data.

For local registration, `ALLOW_PUBLIC_REGISTRATION=true` is enabled in the example environment. Production registration is disabled unless the deployment explicitly sets `ALLOW_PUBLIC_REGISTRATION=true`.

## Database and seed data

Run these from the repository root:

```powershell
pnpm prisma:generate
pnpm db:push
pnpm db:seed
```

The seed command adds demo business records. It creates a superadmin only when `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` are both set; the password must contain at least 12 characters and is hashed with Argon2id. With `NVIDIA_API_KEY` set, it writes real 1024-dimensional knowledge embeddings; without it, the entries stay pending until re-indexed. Seeding deletes demo-business child records before recreating them, so do not run it as a production refresh.

## API and authentication

REST routes use the `/api` prefix. Health endpoints are `GET /health` and `GET /health/ready`. The frontend uses `NEXT_PUBLIC_API_URL` ending in `/api` and `NEXT_PUBLIC_SOCKET_URL` set to the API origin. See [production.md](production.md) for deployment, trust-proxy, provider webhook, and secret configuration details.

The dashboard signs in through `/api/auth/login`, sends bearer tokens for protected requests, rotates refresh tokens, and authenticates Socket.IO connections. Business access is checked against the current user and tenant. Channel credentials are excluded from normal API responses.

## Workspace commands

```powershell
pnpm build
pnpm lint
pnpm test
pnpm format
```

The repository does not yet include a complete automated API and frontend test suite; the package test command is not a substitute for end-to-end verification. See [production.md](production.md) before deploying or handling customer conversations.
