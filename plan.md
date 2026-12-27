# AgencyBot — Master Implementation & Strategic Business Plan

> **Product Vision:** The premier white-label AI automation platform empowering marketing and digital agencies to deliver 24/7 autonomous sales, lead qualification, and customer support agents for local businesses across WhatsApp and Instagram.

---

## 1. Agency Business Model & Unit Economics

### 1.1 The Market Opportunity
Local businesses (clinics, salons, diagnostic centers, consultancies, real estate brokers, and boutique e-commerce stores) lose up to **60% of inbound leads** because:
- Inbound inquiries come late in the evening or over weekends when staff is offline.
- Front-desk staff takes 2–4 hours to reply, by which time the lead has contacted a competitor.
- Staff spends 70% of their workday answering repetitive FAQs ("timing kya hai?", "appointment fee?", "location?").

AgencyBot eliminates this problem by providing an intelligent AI agent that:
1. Responds in **under 3 seconds** 24/7 on WhatsApp and Instagram in Hindi, English, and Hinglish.
2. Answers complex business questions using the client's verified knowledge base.
3. Automatically books appointments, checks slot availability, captures high-intent leads, and routes sensitive queries to human staff.

### 1.2 Pricing Model & Agency Margins

| Tier | Monthly Client Retainer | Setup Fee | Target Audience | What's Included |
| :--- | :--- | :--- | :--- | :--- |
| **Starter Pilot** | ₹5,999 / mo ($75) | ₹9,999 ($120) | Solo Doctors, Salons, Boutique Stores | 1 WhatsApp Channel, 1,000 AI msgs/mo, Basic FAQs, Human Handoff |
| **Growth Pro** | ₹12,999 / mo ($160) | ₹19,999 ($240) | Multi-chair Clinics, Gyms, Consultancies | WhatsApp + Instagram, 5,000 AI msgs/mo, Appointment Booking Tool, Lead CRM |
| **Enterprise Agency** | ₹24,999 / mo ($300) | ₹34,999 ($420) | Hospitals, Real Estate, Auto Dealerships | Unlimited channels, 15,000 AI msgs/mo, Custom RAG, Vision analysis, Priority SLA |

#### Monthly Cost per Client to Agency:
- **TiDB Cloud Compute (Serverless):** ~₹150 ($1.80) per client
- **Railway Infrastructure (Shared Monorepo):** ~₹250 ($3.00) per client
- **NVIDIA NIM Nemotron API Inference:** ~₹400 ($5.00) per 3,000 conversations
- **Evolution API (Shared Server):** ~₹100 ($1.20) per client
- **Total Agency COGS per Client:** **~₹900 ($11.00) / month**
- **Agency Net Margin:** **85% – 92%**

---

## 2. Master Development Roadmap (Phases 1 – 8)

```
+---------------------------------------------------------------------------------------+
|                               AGENCYBOT MASTER ROADMAP                                |
+---------------------------------------------------------------------------------------+
|  Phase 1: Foundation & Shared Types          [COMPLETED]                              |
|  Phase 2: Database & TiDB Cloud Schema        [COMPLETED]                              |
|  Phase 3: Core Multi-Tenant API (NestJS 11)   [COMPLETED]                              |
|  Phase 4: AI Engine & RAG (NVIDIA Nemotron)   [COMPLETED]                              |
|  Phase 5: Messaging & Evolution API/Meta      [COMPLETED]                              |
|  Phase 6: Frontend Dashboard (Next.js 15)     [COMPLETED]                              |
|  Phase 7: Pre-Release Launch Reel Video       [COMPLETED]                              |
|  Phase 8: Production Deployment & Onboarding  [ACTIVE / READY FOR CLOUD]              |
+---------------------------------------------------------------------------------------+
```

---

### Detailed Phase Breakdown

#### Phase 1: Foundation & Workspace Scaffolding (Completed)
- Configured Turborepo monorepo with `pnpm workspaces`.
- Established `packages/shared` housing common types, DTOs, regex validators, phone formatters, and timezone helpers.
- Standardized TypeScript build configurations across all apps and packages.

#### Phase 2: Database Design & TiDB Cloud Vector Engine (Completed)
- Designed 18 multi-tenant Prisma models covering Users, Businesses, Channels, Conversations, Messages, Appointments, Orders, and Subscriptions.
- Engineered native vector search support using TiDB Cloud's `VEC_COSINE_DISTANCE` function.
- Created `seed.ts` featuring a SuperAdmin account and a fully populated demo client (`Dr. Smile Dental Clinic`).

#### Phase 3: Core Multi-Tenant Backend (Completed)
- Built NestJS 11 enterprise backend with modular architecture.
- Implemented Argon2id password hashing, JWT strategy, and role-based access control (`SUPER_ADMIN`, `BUSINESS_OWNER`, `STAFF`).
- Created `TenantMiddleware` enforcing multi-tenant isolation across all routes.
- Built CRUD modules for Businesses, Channels, Conversations, and Subscriptions.
- Engineered Socket.IO WebSocket gateway with business room broadcasting.

#### Phase 4: AI Engine & RAG Pipeline (Completed)
- Developed `packages/ai-engine` integrating NVIDIA Nemotron (`nvidia/nemotron-3.5-super` and `nvidia/nemotron-3.5-super-vl`).
- Implemented knowledge base chunking and cosine similarity RAG retrieval.
- Programmed prompt builder with guardrails, tone adaptation, and multilingual support (Hindi, Hinglish, English).
- Implemented 7 core business tools with deterministic execution.

#### Phase 5: Messaging Infrastructure (Completed)
- Integrated Evolution API v2 for WhatsApp message ingestion and replies.
- Implemented Meta Graph API webhook handler for Instagram Direct Messages.
- Built BullMQ message queue with Redis backing to decouple webhook ingress from AI generation.

#### Phase 6: Modern Web Dashboard (Completed)
- Developed Next.js 15 administrative console with Tailwind CSS.
- Built tenant switcher for agency operators.
- Implemented 3-pane real-time conversation inbox with live message bubbles, human takeover, and contact details.
- Built knowledge base management interface and manual subscription billing ledger.

#### Phase 7: Pre-Release Marketing Reel (Completed)
- Produced a 75-second high-energy, vertical (1080x1920) promotional video (`agencybot_prerelease_reel.mp4`).
- Integrated realistic Hindi female voiceover generated via Google Gemini TTS.
- Implemented dynamic scene transitions, typography, customer pain points, and call-to-action badges.

#### Phase 8: Cloud Deployment & Client Onboarding (Current Step)
- Deploy monorepo services to Railway (`apps/api` and `apps/web`).
- Provision live TiDB Cloud Serverless database and execute migrations.
- Connect production Evolution API instance and configure webhooks.
- Register Meta Developer App for Instagram messaging scopes.
- Onboard initial cohort of 10 pilot businesses.

---

## 3. Client Onboarding Blueprint

```
+---------------------------------------------------------------------------------+
|                         CLIENT ONBOARDING WORKFLOW (15 MIN)                     |
+---------------------------------------------------------------------------------+
|                                                                                 |
|  1. Agency registers Business in Dashboard (Name, Phone, Category, Hours)       |
|                                     |                                           |
|  2. Ingest Knowledge Base (Upload FAQ sheet, service menu, pricing list)        |
|                                     |                                           |
|  3. Connect WhatsApp: Client scans QR code displayed on dashboard screen        |
|                                     |                                           |
|  4. Connect Instagram: Link Facebook Page and grant DM webhook access           |
|                                     |                                           |
|  5. Test Live: Send test WhatsApp query ("Hi, timing kya hai?")                 |
|                                     |                                           |
|  6. Go Live: AI handles all inquiries; staff monitors 3-pane live console        |
|                                                                                 |
+---------------------------------------------------------------------------------+
```

---

## 4. Risk Assessment & Mitigation

| Potential Risk | Severity | Mitigation Strategy |
| :--- | :--- | :--- |
| **WhatsApp Disconnection** | Medium | Evolution API auto-reconnects instances; dashboard alerts staff if instance state changes to `DISCONNECTED`. |
| **AI Hallucination** | Low | System prompt enforces strict grounded-RAG rules: if information is missing from the knowledge base, the bot politely asks the user to wait and escalates to human staff. |
| **Rate Limiting during Spikes**| Low | Inbound webhooks immediately enqueue messages into BullMQ; Redis buffers requests and processes them sequentially without dropping jobs. |
| **Meta 24-Hour Policy** | Medium | AgencyBot tracks the timestamp of the customer's last inbound message; outbound replies after 24 hours trigger an error notice alerting staff to reach out via WhatsApp/Phone instead. |
