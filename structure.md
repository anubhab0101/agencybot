# AgencyBot — Monorepo Architecture & Directory Structure

> **Workspace Engine:** pnpm Workspaces + Turborepo  
> **Repository Type:** Multi-Tenant Omnichannel AI Platform

---

## 1. Monorepo Root Directory Layout

```
agencybot/
├── .env.example              # Master template for all environment variables
├── .gitignore                # Git exclusions (node_modules, dist, .next, etc.)
├── agencybot_prerelease_reel.mp4 # Final 1080x1920 60fps marketing reel with Gemini Hindi voice
├── package.json              # Monorepo root scripts (build, dev, lint, test)
├── pnpm-lock.yaml            # Deterministic lockfile across all packages
├── pnpm-workspace.yaml       # Workspace package definitions (apps/*, packages/*)
├── Procfile                  # Railway web process declarations
├── railway.json              # Railway deployment specifications
├── README.md                 # Project introduction and quick-start guide
├── tsconfig.base.json        # Base TypeScript compiler options
├── turbo.json                # Turborepo task pipeline and caching rules
│
├── apps/
│   ├── api/                  # NestJS 11 Core REST & WebSocket Server
│   └── web/                  # Next.js 15 Administrative Portal
│
└── packages/
    ├── shared/               # Shared TypeScript types, DTOs, and utility helpers
    ├── database/             # Prisma schema, TiDB vector extensions, and seed data
    └── ai-engine/            # NVIDIA Nemotron client, RAG search, and tool registry
```

---

## 2. Detailed Breakdown of Apps & Packages

### 2.1 `packages/shared` — Domain Types & Utilities
Contains cross-cutting domain definitions imported by both frontend and backend to guarantee strict end-to-end type safety.

```
packages/shared/
├── package.json
├── tsconfig.json
└── src/
    ├── index.ts              # Central export barrel
    ├── constants/
    │   └── index.ts          # Default pagination, timeouts, token limits, system constants
    ├── types/
    │   ├── index.ts          # Type re-exports
    │   ├── ai.types.ts       # Chat completions, tool schemas, token usage metrics
    │   ├── business.types.ts # Business profiles, working hours, address, team roles
    │   ├── channel.types.ts  # WhatsApp & Instagram channel configs and credentials
    │   ├── conversation.types.ts # Conversation status, assignment, urgency tags
    │   ├── knowledge.types.ts   # Knowledge categories, Q&A entries, chunk payloads
    │   ├── message.types.ts     # Message roles, media attachments, delivery status
    │   ├── subscription.types.ts # Tier limits, quota tracking, payment records
    │   └── tool.types.ts        # Tool definitions, parameters, execution results
    └── utils/
        ├── index.ts          # Utility re-exports
        ├── phone.ts          # E.164 phone formatting, country code extraction, WhatsApp JID parser
        ├── time.ts           # Business hours checker, timezone converter (IST/UTC), slot generator
        └── validation.ts     # Email, phone, URL, and tax ID validation helpers
```

---

### 2.2 `packages/database` — TiDB Cloud & Prisma ORM
Manages data modeling, migrations, native vector similarity search, and database seeding.

```
packages/database/
├── package.json
├── tsconfig.json
└── prisma/
    ├── schema.prisma         # 18 Multi-tenant data models & relation definitions
    └── seed.ts               # Database seed script (SuperAdmin & Dr. Smile Dental Clinic)
```

#### Core Database Models in `schema.prisma`:
1. `User`: Agency operators, business owners, and staff members.
2. `Business`: Tenant organization entity with business name, slug, phone, and tier.
3. `BusinessProfile`: Working hours, address, tax details, currency, and emergency contacts.
4. `Channel`: Communication endpoints (WhatsApp instances, Instagram pages).
5. `KnowledgeCategory`: Topical categories grouping business FAQs and documents.
6. `KnowledgeEntry`: Individual question-and-answer pairs or operational articles.
7. `KnowledgeChunk`: Segmented text entries with vector embeddings for RAG retrieval.
8. `AgentConfig`: Tenant-specific AI persona, tone, language, and system prompt parameters.
9. `Contact`: Customer profile across WhatsApp and Instagram channels.
10. `Conversation`: Active or archived chat session between contact and business.
11. `Message`: Individual inbound and outbound messages with timestamps and status.
12. `Subscription`: Tenant subscription plan, active cycle, and feature limits.
13. `Payment`: Manual and gateway payment transaction records.
14. `AutomationRule`: Rule-based keyword triggers and routing automations.
15. `BusinessTool`: Active tools enabled for the tenant's AI agent.
16. `Appointment`: Bookings scheduled by customers via AI or staff.
17. `Order`: E-commerce / service orders placed or tracked via conversation.
18. `Lead`: High-intent customer inquiries qualified by the AI agent.

---

### 2.3 `packages/ai-engine` — NVIDIA Nemotron & Tool Calling
Encapsulates all generative AI operations, RAG context assembly, and autonomous business tools.

```
packages/ai-engine/
├── package.json
├── tsconfig.json
└── src/
    ├── index.ts              # Package entry point
    ├── nemotron-client.ts    # OpenAI-compatible client for NVIDIA NIM (`build.nvidia.com`)
    ├── prompt-builder.ts     # Dynamic prompt compiler with tenant tone, hours, & guardrails
    ├── rag-engine.ts         # Query chunker and TiDB cosine similarity vector searcher
    └── tools/
        ├── index.ts          # Tool registry exports
        ├── tool-registry.ts  # JSON Schema definitions for LLM function calling
        └── tool-executors.ts # Deterministic executors for:
                              # - book_appointment
                              # - check_availability
                              # - cancel_appointment
                              # - track_order
                              # - capture_lead
                              # - escalate_to_human
                              # - get_business_info
```

---

### 2.4 `apps/api` — NestJS 11 Core Backend Server
Enterprise backend handling authentication, multi-tenant isolation, webhooks, queues, and realtime events.

```
apps/api/
├── package.json
├── tsconfig.json
└── src/
    ├── main.ts               # Application bootstrap (CORS, validation pipes, Swagger, port)
    ├── app.module.ts         # Root dependency injection container
    ├── common/
    │   ├── decorators/       # @CurrentTenant(), @CurrentUser(), @Roles()
    │   ├── filters/          # HttpExceptionFilter (global standardized error responses)
    │   ├── guards/           # JwtAuthGuard, RolesGuard
    │   ├── interceptors/     # LoggingInterceptor, TransformInterceptor
    │   ├── middleware/       # TenantMiddleware (tenant isolation via header or JWT)
    │   └── types/            # Express request augmentations
    └── modules/
        ├── auth/             # Login, signup, password hashing via Argon2id
        ├── businesses/       # Business profile CRUD, working hours, branding
        ├── channels/         # WhatsApp Evolution API instances & Instagram accounts
        ├── conversations/    # Chat inbox, human takeover, tagging, search
        ├── knowledge/        # Knowledge base management, chunking, and vector sync
        ├── messaging/        # Inbound webhooks, BullMQ queues, and outbound sending
        │   └── queue/        # MessageProcessor (BullMQ Redis worker)
        ├── prisma/           # PrismaService lifecycle and database connection pool
        ├── realtime/         # Socket.IO Gateway for live dashboard synchronization
        ├── redis/            # RedisService connection management
        └── subscriptions/    # Plan tiers, limits, usage metrics, and billing
```

---

### 2.5 `apps/web` — Next.js 15 Administrative Portal
Modern administrative interface for agency operators and business owners.

```
apps/web/
├── package.json
├── tsconfig.json
├── tailwind.config.ts        # Dark-theme color palette and component utilities
├── postcss.config.js
└── src/
    ├── app/
    │   ├── layout.tsx        # Root HTML layout with font imports and theme providers
    │   ├── page.tsx          # Marketing landing and redirect logic
    │   ├── globals.css       # Custom scrollbars, animations, and Tailwind base
    │   └── (dashboard)/      # Protected dashboard route group
    │       ├── layout.tsx    # App sidebar, tenant switcher, and user avatar navigation
    │       ├── page.tsx      # Overview analytics (message volume, leads, active chats)
    │       ├── businesses/   # Multi-business creation and settings
    │       ├── channels/     # WhatsApp QR pairing and Instagram connection screen
    │       ├── conversations/# Triple-pane realtime chat console
    │       ├── knowledge/    # Knowledge base categories and FAQ editor
    │       ├── settings/     # Agent persona, tone, and system prompt controls
    │       └── subscriptions/# Active plan details, quotas, and manual payment records
    ├── components/
    │   ├── layout/           # Sidebar, Header, BusinessSwitcher
    │   └── ui/               # Button, Input, Modal, Badge, Dropdown, Tabs
    ├── hooks/                # useSocket, useConversations, useTenant
    ├── lib/                  # Axios API client, auth token helpers, date formatters
    └── types/                # Frontend component state types
```

---

## 3. Core Data & Execution Flows

### 3.1 Inbound WhatsApp Message Flow

```
[Customer on WhatsApp]
        │
        ▼ (Message: "Kal 5 baje appointment mil sakti hai?")
[Evolution API Instance]
        │
        ▼ (HTTP POST Webhook)
[apps/api: /messaging/webhook/whatsapp]
        │ (Fast 200 OK Response)
        ▼ (Enqueue Job)
[BullMQ / Redis Message Queue]
        │
        ▼ (Worker Picks Job)
[MessageProcessor]
        ├── 1. Fetch Contact & Conversation from TiDB
        ├── 2. Query Knowledge Base via TiDB Cosine Vector Search
        ├── 3. Build Dynamic Prompt via PromptBuilder
        ├── 4. Call NVIDIA Nemotron (`nvidia/nemotron-3.5-super`)
        │       └── Nemotron issues tool call: `check_availability(date="2026-11-18", time="17:00")`
        ├── 5. Execute Tool via ToolExecutors -> Returns Available
        ├── 6. Nemotron generates final answer: "Ji haan! Kal shaam 5 baje slot available hai..."
        ├── 7. Send Outbound Message via Evolution API to WhatsApp
        └── 8. Emit Socket.IO Event `message:new` to Web Dashboard
```
