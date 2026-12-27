# AgencyBot — Technical Stack Specification & Architectural Decisions

> **Architecture Style:** Production Multi-Tenant Monorepo (pnpm Workspaces + Turborepo)  
> **Backend Framework:** NestJS 11 (Express, Modular Clean Architecture)  
> **Frontend Framework:** Next.js 15 (App Router, React 19, Server & Client Components)  
> **Database & Vector Engine:** TiDB Cloud Serverless (MySQL 8.0 Wire-Compatible + Native Cosine Vector Index)  
> **AI / LLM Infrastructure:** NVIDIA NIM (`build.nvidia.com` — Nemotron-3.5)  
> **Messaging Integrations:** Evolution API v2 (WhatsApp Engine) & Meta Graph API v21 (Instagram)

---

## 1. High-Level Technology Matrix

| Layer | Technology | Version | Purpose in Platform |
| :--- | :--- | :--- | :--- |
| **Monorepo Engine** | Turborepo + pnpm | Turborepo 2.x, pnpm 9.x | High-performance monorepo build caching & dependency workspace |
| **Backend Framework** | NestJS | 11.x | Enterprise TypeScript backend, DI container, modular routing, guards |
| **Frontend Framework** | Next.js | 15.x | Server-rendered React 19 administrative portal & real-time console |
| **Styling & UI** | Tailwind CSS + Lucide | Tailwind 3.4, Lucide React | Clean, high-density, dark-themed SaaS interface with micro-interactions |
| **Database** | TiDB Cloud Serverless | MySQL 8.0 compatible | Distributed relational storage with zero-maintenance auto-scaling |
| **Vector Engine** | TiDB Native Vector Search | MySQL Extension | High-dimensional embedding storage with `VEC_COSINE_DISTANCE` |
| **ORM** | Prisma ORM | 6.x | Type-safe query generation, migrations, and raw SQL vector integration |
| **In-Memory Cache & Bus**| Redis | 7.x | Realtime pub/sub, Socket.IO adapter state, and BullMQ queue backend |
| **Task Queue** | BullMQ | 5.x | Resilient asynchronous queueing for AI message processing |
| **Realtime WebSockets** | Socket.IO | 4.8.x | Live 3-pane chat updates and human agent handoff synchronization |
| **AI Text Engine** | NVIDIA Nemotron 3.5 | `nvidia/nemotron-3.5-super` | High-reasoning conversational AI for sales, lead capture, and FAQs |
| **AI Vision Engine** | NVIDIA Nemotron 3.5 VL | `nvidia/nemotron-3.5-super-vl` | Multimodal comprehension of user-submitted screenshots and slips |
| **WhatsApp Engine** | Evolution API | 2.1.x (Go/Node) | Zero-cost official-less WhatsApp connection via QR code pairing |
| **Instagram Engine** | Meta Graph API | v21.0 | Official Instagram Direct Message webhooks and reply endpoints |
| **Security & Auth** | Argon2 + Passport JWT | Argon2 0.41, Passport 0.7 | Cryptographically hardened password hashing and stateless session auth |

---

## 2. Layer-by-Layer Architectural Deep Dive

### 2.1 Monorepo Structure & Build Pipeline
AgencyBot is organized as a strict pnpm monorepo driven by **Turborepo**:
```
agencybot/
├── apps/
│   ├── api/            # NestJS 11 backend server
│   └── web/            # Next.js 15 administrative dashboard
└── packages/
    ├── shared/         # Common TypeScript types, DTOs, regex validators, phone utils
    ├── database/       # Prisma schema, migrations, TiDB vector helpers, seed logic
    └── ai-engine/      # Nemotron client, prompt builder, RAG search, business tools
```
- **Shared Dependency Sharing:** Domain logic, enum types (`ChannelType`, `ConversationStatus`, `MessageRole`), and validation functions are written once in `packages/shared` and imported cleanly by both `apps/api` and `apps/web`.
- **Parallel Compilation:** Turbo pipelines (`turbo.json`) execute builds, typechecks, and tests concurrently with topological caching.

---

### 2.2 Backend Architecture: NestJS 11

The backend is built using **NestJS 11** following enterprise domain-driven patterns:

1. **Tenant Isolation Layer (`TenantMiddleware`):**
   - Automatically intercepts incoming HTTP requests.
   - Extracts tenant identity from either `x-business-id` headers or authenticated user JWT claims.
   - Attaches a verified `TenantContext` to the execution lifecycle.
2. **Guards & Interceptors:**
   - `JwtAuthGuard`: Enforces stateless authentication on protected endpoints.
   - `RolesGuard`: Distinguishes between `SUPER_ADMIN`, `BUSINESS_OWNER`, and `STAFF`.
   - `LoggingInterceptor`: Captures request latencies and payload metadata for auditing.
   - `HttpExceptionFilter`: Standardizes error responses across all modules.
3. **Domain Modules:**
   - `AuthModule`: Signup, login, password reset with Argon2id encryption.
   - `BusinessesModule`: Multi-business provisioning, tenant profiles, and business hour configs.
   - `ChannelsModule`: WhatsApp instance management and Instagram page configuration.
   - `ConversationsModule`: Inbox thread management, tagging, assignment, and human takeover.
   - `KnowledgeModule`: Knowledge base categories, Q&A entries, and TiDB vector chunk sync.
   - `MessagingModule`: Inbound webhook ingestion, BullMQ worker dispatch, and outbound delivery.
   - `RealtimeModule`: Socket.IO gateway with business room scoping (`business:${id}`).
   - `SubscriptionsModule`: Tier management, usage quotas, and manual billing tracking.

---

### 2.3 Database & Vector Layer: TiDB Cloud Serverless

Rather than maintaining separate relational databases and standalone vector stores (e.g. Pinecone or Milvus), AgencyBot leverages **TiDB Cloud Serverless**:

1. **Single Source of Truth:**
   - Both relational business data (Users, Businesses, Channels, Messages, Orders, Appointments) and vector embeddings (`KnowledgeChunk.embedding`) reside inside the exact same database.
2. **Native Vector Search Integration:**
   - Utilizes TiDB's native vector distance functions:
     ```sql
     SELECT id, content, title, 
            VEC_COSINE_DISTANCE(embedding, :queryVector) AS distance
     FROM KnowledgeChunk
     WHERE businessId = :businessId AND isActive = 1
     ORDER BY distance ASC
     LIMIT :topK;
     ```
3. **Auto-Scaling & Serverless Economics:**
   - TiDB Serverless dynamically scales compute Request Units (RU) and storage from 0, providing predictable costs and high burst capacity during marketing surges.

---

### 2.4 AI Engine & Autonomous Tool Calling: NVIDIA Nemotron

AgencyBot utilizes NVIDIA's frontier models via the OpenAI-compatible NVIDIA NIM endpoint (`build.nvidia.com`):

1. **Models Deployed:**
   - **Text & Reasoning:** `nvidia/nemotron-3.5-super` (Sub-second time-to-first-token, advanced instruction following in Hindi, English, and Hinglish).
   - **Vision & Documents:** `nvidia/nemotron-3.5-super-vl` (Multimodal analysis of receipts, UPI transaction screenshots, dental smile photos, and catalog images).
2. **RAG Pipeline:**
   - Queries are embedded and matched against tenant knowledge chunks.
   - Relevant chunks are injected into the dynamic system prompt alongside operating hours, active services, and pricing rules.
3. **Dynamic Business Tool Calling:**
   The AI agent is equipped with 7 core operational tools:
   - `book_appointment`: Schedules calendar appointments with duration and staff parameters.
   - `check_availability`: Queries booked slots against business working hours.
   - `cancel_appointment`: Cancels existing bookings upon user verification.
   - `track_order`: Retrieves live shipment status and tracking URLs.
   - `capture_lead`: Records customer intent, budget, timeline, and phone number.
   - `escalate_to_human`: Pauses AI auto-pilot and alerts human staff on the dashboard.
   - `get_business_info`: Returns location, parking, payment methods, and policies.

---

### 2.5 Omnichannel Messaging Pipeline

1. **Evolution API (WhatsApp Engine):**
   - Enables QR-code pairing for clients without requiring expensive Cloud API BSP approvals.
   - Emits `MESSAGES_UPSERT` webhooks to AgencyBot's ingress.
   - Provides outbound endpoints for sending formatted text, interactive buttons, images, and audio notes.
2. **Meta Graph API (Instagram DM):**
   - Connects to Meta's Webhook infrastructure.
   - Operates within Meta's 24-hour customer service window for direct messaging.
3. **Asynchronous BullMQ Pipeline:**
   - Webhook ingress acknowledges incoming messages with `200 OK` in < 50ms.
   - Inbound message payloads are queued in Redis via BullMQ.
   - Dedicated workers pull jobs, query RAG, invoke Nemotron, run tool calls, store the conversation record, and fire the outbound message.

---

### 2.6 Frontend Console: Next.js 15

The administrative dashboard provides agency operators and business owners with a responsive workspace:

1. **Tech Foundation:**
   - Next.js 15 App Router with React 19.
   - Dark-mode optimized with Tailwind CSS and CSS Grid.
2. **Key Interfaces:**
   - **Triple-Pane Realtime Inbox:** Left pane lists threads filtered by status/channel; middle pane displays live chat bubbles with typing indicators and audio players; right pane shows contact CRM data, tags, and human takeover toggles.
   - **Knowledge Base Studio:** Intuitive category and FAQ creator with vector sync status indicators.
   - **Business Switcher:** Allows agency superadmins to seamlessly toggle between multiple business accounts.
   - **Subscription & Invoicing Center:** Tracks active plans, plan limits, and manual bank/UPI payment records.

---

## 3. Technology Rationale & Comparative Evaluation

### Why TiDB Cloud over Supabase / PostgreSQL?
- **MySQL Wire Compatibility:** Seamless compatibility with existing enterprise MySQL tooling and low-friction Node.js MySQL drivers.
- **Unified Vector + Relational:** Eliminates the need for pgvector extension compilation or maintaining external vector stores like Pinecone/Weaviate.
- **Serverless Pricing:** True scale-to-zero model with zero maintenance overhead for an agency managing multiple growing tenants.

### Why NVIDIA Nemotron over Anthropic Claude / OpenAI GPT-4o?
- **Cost-Performance Ratio:** NVIDIA NIM provides frontier reasoning capabilities at significantly lower inference costs.
- **Multilingual Excellence:** Excels at Indian localized phrasing, informal Hinglish, and mixed vernacular queries without losing context.
- **Deterministic Tool Calling:** Strictly adheres to JSON tool schemas for reliable database mutations.

### Why Evolution API over WhatsApp Cloud API?
- **Zero Template Approval Friction:** Businesses can reply freely to customers without pre-submitting message templates.
- **Instant Client Onboarding:** A new client connects their existing WhatsApp Business number in 15 seconds simply by scanning a QR code on their dashboard.
- **Zero Per-Conversation Surcharges:** Saves clients from recurring Meta conversation fees, increasing the agency's retained profit margins.
