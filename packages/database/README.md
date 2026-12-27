# @agencybot/database

Database client, Prisma ORM schema, TiDB Serverless vector search integration, and database seed scripts for **AgencyBot**.

---

## Features

- **TiDB Cloud & MySQL Compatible**: Fully configured with `@prisma/client` and MySQL provider.
- **TiDB Native Vector Search**: Specialized query builder utilizing `VEC_COSINE_DISTANCE`, `VEC_FROM_TEXT`, and native HNSW vector index support on `KnowledgeChunk`.
- **Complete Domain Models**:
  - Multi-tenant architecture (`Business`, `BusinessProfile`, `Channel`, `AgentConfig`).
  - Knowledge Base & Vector RAG (`KnowledgeCategory`, `KnowledgeEntry`, `KnowledgeChunk`).
  - Messaging & Omnichannel (`Contact`, `Conversation`, `Message`).
  - Subscriptions & Payments (`Subscription`, `Payment`).
  - Automated Operations (`AutomationRule`, `BusinessTool`, `Appointment`, `Order`, `Lead`).
- **Comprehensive Seed Script**: Optionally seeds a superadmin user (via `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`), complete demo business ("Apex Smiles Dental Care"), operating schedule, clinical FAQs, function-calling tools, and sample conversations. When `NVIDIA_API_KEY` is set, it generates real 1024-dim embeddings with `nvidia/nv-embedqa-e5-v5`; otherwise entries remain pending for later re-indexing.

---

## Directory Structure

```
packages/database/
├── prisma/
│   ├── schema.prisma       # Complete Prisma schema
│   └── seed.ts             # Comprehensive database seeder
├── scripts/
│   ├── init-tidb-vector.sql # DDL to create VECTOR column & HNSW index
│   └── vector-helpers.sql  # SQL queries for semantic vector search
├── src/
│   ├── index.ts            # Prisma client singleton, connection helpers
│   └── vector-search.ts    # TiDB vector search builder & utility functions
├── package.json
└── tsconfig.json
```

---

## Environment Variables

Configure `DATABASE_URL` in your `.env` file (or provide `TIDB_DATABASE_URL`).

### TiDB Cloud Serverless Connection Format:
```env
# Standard TiDB Cloud Serverless Connection String:
DATABASE_URL="mysql://<user>:<password>@<host>:4000/agencybot?sslaccept=strict&connection_limit=10&connect_timeout=15&pool_timeout=15"
```

| Parameter | Recommended Value | Purpose |
| :--- | :--- | :--- |
| `sslaccept` | `strict` | **Mandatory** for TiDB Cloud. Enforces TLS verification against root CAs. |
| `connection_limit`| `10` | Caps connection pool size per process to prevent serverless connection exhaustion. |
| `connect_timeout` | `15` | Seconds allowed for establishing TLS connections during cold starts. |
| `pool_timeout` | `15` | Seconds to wait before timing out when checking out a connection from the pool. |

> **Note on Special Characters:** If your TiDB Cloud password contains characters such as `@`, `#`, `%`, or `&`, they must be percent-encoded (e.g. `@` becomes `%40`).

### Local Development Fallback:
```env
DATABASE_URL="mysql://root:@localhost:3306/agencybot"
```

---

## Usage

### 1. Generating Prisma Client

```bash
pnpm --filter @agencybot/database prisma:generate
```

### 2. Pushing Schema to TiDB Cloud

```bash
pnpm --filter @agencybot/database db:push
```

### 3. Initializing TiDB Vector Index

Run `scripts/init-tidb-vector.sql` on TiDB Cloud SQL Editor, or call the runtime initialization helper:

```typescript
import { prisma, initTiDBVectorTable } from '@agencybot/database';

await initTiDBVectorTable(prisma, 1024); // 1024 for NVIDIA nv-embedqa-e5-v5, 768 for Gemini, 1536 for OpenAI
```

### 4. Running the Database Seed

```bash
pnpm --filter @agencybot/database db:seed
```

### 5. Semantic Vector Search Example

```typescript
import { prisma, searchSimilarChunks } from '@agencybot/database';

const results = await searchSimilarChunks(prisma, {
  businessId: 'your-business-uuid',
  queryVector: [0.012, -0.045, ...], // 1024-dim (nv-embedqa-e5-v5) or 1536-dim float array
  limit: 5,
  minScore: 0.65, // minimum similarity score
});

for (const chunk of results) {
  console.log(`[Score: ${chunk.score.toFixed(3)}] ${chunk.entryTitle}: ${chunk.content}`);
}
```
