# AgencyBot Backend API (`apps/api`)

Enterprise Multi-Tenant WhatsApp & Instagram AI Automation Platform Backend built with **NestJS 11**, **TiDB / MySQL**, **Prisma ORM**, **Redis**, and **Socket.IO**.

## Architecture & Features

- **NestJS 11 Modular Architecture**:
  - `auth`: Multi-tenant authentication, Argon2id password hashing, JWT access + refresh tokens, Passport strategy.
  - `businesses`: Multi-tenant agency client management, stats dashboard aggregation, auto AI agent provisioning.
  - `channels`: WhatsApp (Evolution API integration & QR Code pairing) and Instagram messaging channels.
  - `conversations`: Unified multi-channel conversation inbox, live messages, manual human takeover & bot release toggle.
  - `subscriptions`: Plan tier enforcement (Free, Starter, Pro, Enterprise), manual bank transfer logging, verification, and renewal tracking.
  - `realtime`: Low-latency Socket.IO gateway (`RealtimeGateway`) for live chat updates, typing indicators, and takeover alerts.
  - `prisma`: TiDB MySQL-compatible high-performance ORM service.
  - `redis`: High-speed caching, pub/sub, and rate limiting infrastructure.

- **Common Utilities**:
  - **Decorators**: `@CurrentUser()`, `@CurrentBusiness()`, `@Roles(...)`, `@Public()`
  - **Guards**: `JwtAuthGuard`, `RolesGuard`
  - **Middleware**: `TenantContextMiddleware` (extracts tenant context from `x-business-id`, JWT tokens, or webhooks)
  - **Filters**: `GlobalExceptionFilter` (Prisma error translation, standardized API error responses)
  - **Interceptors**: `TransformInterceptor` (standard `{ success, statusCode, data, timestamp }`), `LoggingInterceptor`

## Realtime Events (Socket.IO)

| Event Name | Direction | Payload / Description |
|---|---|---|
| `join_business_room` | Client -> Server | `{ businessId }` - Subscribes to all business-wide events |
| `leave_business_room` | Client -> Server | `{ businessId }` - Unsubscribes from business room |
| `join_conversation_room` | Client -> Server | `{ conversationId }` - Subscribes to single conversation thread |
| `leave_conversation_room` | Client -> Server | `{ conversationId }` - Leaves conversation thread |
| `typing_indicator` | Client <-> Server | `{ conversationId, sender, isTyping }` - Broadcasts live typing |
| `new_message` | Server -> Client | New incoming or outgoing message |
| `conversation_updated` | Server -> Client | Status changes, unread counters, assignments |
| `human_takeover_alert` | Server -> Client | Realtime alert when agent takes over or releases bot |
| `channel_status_changed` | Server -> Client | Status updates (CONNECTED, QR_READY, DISCONNECTED) |

## API Routes Overview

Global Prefix: `/api`

### Auth (`/api/auth`)
- `POST /api/auth/register` - Create owner account & default business
- `POST /api/auth/login` - Authenticate with email/password
- `POST /api/auth/refresh` - Refresh access token
- `GET  /api/auth/me` - Get authenticated profile & permissions

### Businesses (`/api/businesses`)
- `GET    /api/businesses` - List client businesses (Agency Admin / Superadmin)
- `POST   /api/businesses` - Create new business
- `GET    /api/businesses/current` - Get active business details
- `GET    /api/businesses/stats` - Get summary KPI stats (channels, conversations, unread)
- `GET    /api/businesses/:id` - Get specific business profile
- `PATCH  /api/businesses/:id` - Update business settings/logo
- `PATCH  /api/businesses/:id/active` - Toggle business active state
- `PATCH  /api/businesses/:id/automation` - Toggle AI automation globally for business
- `DELETE /api/businesses/:id` - Delete business

### Channels (`/api/channels`)
- `GET    /api/channels` - List channels for current business
- `POST   /api/channels/connect` - Connect WhatsApp (Evolution API) or Instagram
- `GET    /api/channels/:id/status` - Probe live connection state
- `GET    /api/channels/:id/qr` - Fetch fresh WhatsApp QR code for pairing
- `POST   /api/channels/:id/disconnect` - Logout / disconnect channel
- `DELETE /api/channels/:id` - Remove channel

### Conversations (`/api/conversations`)
- `GET  /api/conversations` - Filtered list of conversation threads (search, status, channelId, takeover)
- `GET  /api/conversations/:id` - Get conversation metadata & recent messages
- `GET  /api/conversations/:id/messages` - Paginated message history
- `POST /api/conversations/:id/messages` - Send manual human reply & dispatch to channel
- `POST /api/conversations/:id/takeover` - Human takeover (pauses AI bot)
- `POST /api/conversations/:id/release` - Release back to automated AI bot
- `POST /api/conversations/:id/close` - Close conversation

### Subscriptions (`/api/subscriptions`)
- `GET   /api/subscriptions` - View current plan, limits, and renewal dates
- `PUT   /api/subscriptions/plan` - Change plan tier (Starter, Pro, Enterprise)
- `GET   /api/subscriptions/payments` - View payment transaction records
- `POST  /api/subscriptions/:id/payments` - Log manual payment transfer receipt
- `PATCH /api/subscriptions/payments/:paymentId/verify` - Approve/reject manual payment (Admin)

### System
- `GET /api/health` - Health check endpoint
