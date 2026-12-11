# AgoraFlow — System Design

> **Tagline:** Ideas. Decisions. Execution.  
> **Architecture:** Multi-Tenant Modular Monolith (`NestJS 11` API + Worker + `Next.js 15` Frontend).  
> **Canonical Reference Suite:** See [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE-DESIGN.md](DATABASE-DESIGN.md), [API-REFERENCE.md](API-REFERENCE.md), [REALTIME-AND-CHAT.md](REALTIME-AND-CHAT.md), [SECURITY-AND-CI.md](SECURITY-AND-CI.md), and [DEPLOYMENT-AND-DEV.md](DEPLOYMENT-AND-DEV.md).

---

## 1. High-Level System Design

AgoraFlow follows a modular, domain-driven monolith rather than microservices, separating:
- **Frontend (`frontend/`):** Next.js 15 App Router, React 19, TypeScript, Tailwind CSS 4, TanStack Query, Zustand, Axios, Socket.IO Client, Recharts, and `@dnd-kit`.
- **API Process (`backend/src/main.ts`):** NestJS 11 HTTP REST (`/api/v1`) and Socket.IO WebSocket gateway (`AppGateway`) with Redis Pub/Sub scaling.
- **Worker Process (`backend/src/worker.ts`):** Separate Nest application context running BullMQ workers (`ActivityWorker`, `GovernanceWorker`, `AiWorker`, `NotificationWorker`).
- **Primary Data Stores:** PostgreSQL 16 (30 TypeORM tables, 15 migrations) and Redis 7 (cache, throttler storage, BullMQ queues, Socket.IO Pub/Sub).
- **External Integrations:** Google Gemini (`@google/genai` + Zod validation), Stripe Billing & Webhooks, Nodemailer SMTP, and `LocalStorageService` (`uploads/`) behind `IStorageService`.

For full system, backend, frontend, auth, governance, chat, AI, and Docker Mermaid diagrams, see [ARCHITECTURE.md](ARCHITECTURE.md).

---

## 2. Multi-Tenancy & Isolation Strategy

AgoraFlow uses a **shared-database, shared-schema** multi-tenant architecture backed by application-layer enforcement:
- Tenant-scoped tables carry `organization_id` (NOT NULL, indexed, UUID FK).
- `OrgMembershipGuard` validates `x-organization-id` (UUID check), verifies active organization membership (request cache → Redis `cache:membership:{userId}:{orgId}` → PostgreSQL), and attaches `organizationId`, `role`, and computed `permissions` (`21` permissions).
- **Subgroup Privacy:** `organization_subgroups` and `membership_subgroups` scope private proposals, subgroup voting restrictions, and subgroup chat rooms. Even organization admins cannot enter subgroup chat rooms they do not belong to.

---

## 3. Data & Persistence Model

AgoraFlow maintains **30 PostgreSQL entities** managed strictly with `synchronize: false` across 15 migrations:
- **Identity & Auth:** `users`, `email_verification_tokens`, `password_reset_tokens`, `refresh_tokens`
- **Multi-Tenancy:** `organizations`, `memberships`, `organization_subgroups`, `membership_subgroups`, `invites`
- **Governance & AI:** `proposals`, `proposal_comments`, `governance_events`, `proposal_votes`, `proposal_ai_suggestions`, `analytics_reports`
- **Execution & Files:** `projects`, `project_milestones`, `tasks`, `task_dependencies`, `attachments`
- **Chat & Notifications:** `chat_rooms`, `chat_messages`, `chat_read_states`, `notifications`
- **Observability & Billing:** `activities`, `plans`, `subscriptions`, `organization_usage`, `billing_invoices`, `processed_webhooks`

Full entity definitions, foreign keys, partial unique indexes, soft-delete columns (`deleted_at`), cascade rules, and the complete Mermaid ER diagram are in [DATABASE-DESIGN.md](DATABASE-DESIGN.md).

---

## 4. Consistency, Transactions & Event Boundaries

### Strong Consistency (PostgreSQL ACID Transactions)
Used when multiple tables must succeed or fail together:
- Proposal creation + initial `governance_events` audit entry
- Stage transitions (`voting` setup, `approved`/`rejected` decisions) + `governance_events`
- Approved proposal → Project conversion (`SELECT ... FOR UPDATE` proposal lock → create `Project` + optional `ProjectMilestone` + confirmed `Task`s → accept `ProposalAiSuggestion` → move proposal to `implemented`)
- Project soft-delete cascading soft deletes to project tasks + reconciling task usage counters
- Chat message send (`ChatMessage` insert with `clientMessageId` dedup + update `chat_rooms.last_message_at` + upsert sender `chat_read_states`)

### Eventual Consistency (Post-Commit Domain Events & BullMQ)
Domain events (`EventEmitter2`) and BullMQ jobs are dispatched strictly **after** transaction commit:
- **Queues (`QueueService`):** `ACTIVITY_QUEUE`, `NOTIFICATIONS_QUEUE`, `GOVERNANCE_QUEUE` (`governance:close-voting` + 60s `governance:sweep-expired-votes`), `AI_QUEUE` (`ai:summarize-proposal`, `ai:comment-sentiment`, `ai:readiness-brief`, `ai:suggest-project`).
- **Real-Time (`RealtimeListener`):** Forwards `REALTIME_EVENT_PREFIXES` events to Socket.IO rooms (`org:{orgId}`, `proposal:{proposalId}`, `chat:{roomId}`, `user:{userId}`), and evicts `socketsLeave` immediately upon membership or subgroup revocation.

---

## 5. Security & Error Handling Summary

- **Passwords:** Argon2 (`argon2 ^0.44.0`)
- **Tokens:** Short-lived JWT (`15m`) + rotated SHA-256 refresh tokens with family reuse detection
- **Rate Limiting:** Redis-backed `CustomThrottlerGuard` (`100 req/min` global default; `5–10 req/min` on public auth routes)
- **Standardized Errors:** `AppExceptionFilter` catches `AppError` and `HttpException` into `{ success: false, error: { code, message } }` while preserving Terminus `/api/v1/health` 503 health payloads.

See [SECURITY-AND-CI.md](SECURITY-AND-CI.md) for the complete security matrix and live `npm audit` remediation status.
