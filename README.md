# AgoraFlow

**Ideas. Decisions. Execution.**

AgoraFlow is an AI-powered, multi-tenant collaborative decision-making, real-time messaging, and project-management SaaS platform built with Next.js 15, NestJS 11, PostgreSQL 16, Redis 7, Socket.IO, and Google Gemini.

> `Proposal → Discussion → AI Analysis → Voting → Decision → Project → Tasks → Execution`

---

## Why AgoraFlow

Modern teams typically split ideation, discussion, voting, messaging, and execution across disconnected tools — ideas are lost in chat threads, polls run without governance context, and approved initiatives must be manually reconstructed inside project trackers.

AgoraFlow unifies the entire lifecycle inside one multi-tenant workspace:
- **Startups & Engineering Teams:** Turn structured proposals into scoped milestones and Kanban tasks with dependency tracking.
- **Software Agencies & Remote Teams:** Coordinate clients or departments with organization switching, subgroup isolation, real-time chat, and activity audit logs.
- **Committee-Driven & Community Organizations:** Enforce quorum rules, approval thresholds, automated voting deadlines, and human-confirmed project execution.

---

## Key Features (Implemented)

- **Multi-Tenant Organizations & Subgroups:** Create organizations, switch workspaces (`x-organization-id`), manage members and roles (`admin` / `member`), enforce **21 granular RBAC permissions**, configure governance defaults (quorum %, approval threshold %, subgroup voting restrictions), and organize teams into **subgroups**.
- **Email & Share-Link Invitations:** Send single-use email invitations (with resend and revoke) or generate multi-use shareable invite links with configurable max uses and expiration.
- **Authentication & Session Lifecycle:** Argon2 password hashing, mandatory 24-hour email verification, forgot/reset password links, short-lived JWT access tokens (`15m`), and rotating SHA-256 refresh tokens (`7d`) with token-family reuse detection.
- **Proposals & 8-Stage Governance Workflow:** Draft, submit, open discussion, launch voting, enter review, approve/reject decisions, and implement approved proposals with an immutable `governance_events` timeline.
- **Threaded Discussions:** Stage-gated comments with edit/delete controls and asynchronous comment sentiment tagging.
- **Voting & Automated Deadlines:** Cast or update `Yes` / `No` / `Abstain` votes with real-time quorum and threshold evaluation plus BullMQ delayed deadline closing and 60-second safety sweeps (`/polls`).
- **Google Gemini AI Intelligence (`@google/genai` + Zod):** Backend-only asynchronous workers and Admin endpoints delivering proposal summaries & category tags, comment sentiment classification, governance readiness briefs, AI project/task breakdown previews, and executive analytics reports — always keeping **mandatory human confirmation** before creating projects or tasks.
- **Projects, Milestones, Kanban & Dependencies:** Transactional proposal-to-project conversion (`projects.source_proposal_id`), project progress tracking, milestones CRUD, `@dnd-kit` drag-and-drop Kanban board, filtered task lists, and cycle-checked DAG task dependencies.
- **Real-Time Group & Subgroup Chat (`/chats`):** Membership-derived organization group rooms and private subgroup rooms, PostgreSQL message persistence, upward cursor pagination, `clientMessageId` idempotency, per-user unread counters, and immediate Socket.IO room eviction upon membership removal.
- **Live Updates, Analytics & Notifications:** Redis-backed Socket.IO broadcasts (`@socket.io/redis-adapter`), persisted notification center with real-time bell counts, activity audit feed, and server-side workspace/project/governance analytics (`/analytics`).
- **Billing, Quotas & File Attachments:** Stripe Checkout, Customer Portal, idempotent webhook processing (`processed_webhooks`), invoice history, monthly AI job quotas (`Free` / `Pro` / `Enterprise`), SMTP email templates, and 5 MB attachment uploads (`LocalStorageService` under `uploads/`).

---

## Screenshots

The images below are captures stored in [`screenshots/`](screenshots/) illustrating core workspace, authentication, organization, project, task, and notification flows.

> **Note:** These existing captures show the earlier workspace UI prior to the AgoraFlow rebrand and before capture of dedicated Governance/Proposals, Voting, AI Analysis, Group/Subgroup Chat, Analytics, and Billing screens (see our [Documentation Report](docs/DEPLOYMENT-AND-DEV.md) regarding live Chrome DevTools capture requirements).

| Dashboard Overview | Dashboard Analytics & Activity |
| :---: | :---: |
| ![Dashboard Overview](screenshots/dashboard/1.png) | ![Dashboard Widgets](screenshots/dashboard/2.png) |

| Organizations & Members | Invitations |
| :---: | :---: |
| ![Organization Workspace](screenshots/dashboard/organization.png) | ![Send Invitation](screenshots/dashboard/send-invitation.png) |

| Projects & Milestones | Kanban Task Board |
| :---: | :---: |
| ![Projects List](screenshots/dashboard/projects.png) | ![Tasks Kanban Board](screenshots/dashboard/tasks.png) |

| Project Detail | Notifications Center |
| :---: | :---: |
| ![Project Detail](screenshots/dashboard/project-detail.png) | ![Notifications Dropdown](screenshots/dashboard/notifications.png) |

| Login | Registration | Password Reset |
| :---: | :---: | :---: |
| ![Login](screenshots/auth/login.png) | ![Register](screenshots/auth/register.png) | ![Forgot Password](screenshots/auth/forgot-password.png) |

---

## Technology Stack

Verified directly against [`frontend/package.json`](frontend/package.json), [`backend/package.json`](backend/package.json), and infrastructure configs:

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Next.js `^15.3.1` (`15.5.29`), React `^19.1.0`, TypeScript `^5.8.3`, Tailwind CSS `^4.1.4`, TanStack Query `^5.75.2`, Zustand `^5.0.5`, Axios `^1.9.0` (`1.22.0`), React Hook Form `^7.72.1`, Zod `^4.3.6`, `@dnd-kit/*`, Recharts `^2.15.4`, `cmdk`, `lucide-react`, Socket.IO Client `^4.8.3` |
| **Backend API & Worker** | NestJS `^11.1.19`, TypeScript `^6.0.2`, TypeORM `^0.3.28` (`0.3.31`), Class-Validator, Joi, `nestjs-pino`, `@nestjs/event-emitter`, `@nestjs/throttler`, `@nestjs/terminus` |
| **Database & Caching** | PostgreSQL 16 (`pg ^8.20.0`), Redis 7 (`ioredis ^5.10.1`), BullMQ `^5.75.2` |
| **Real-Time** | Socket.IO `^4.8.3` + `@socket.io/redis-adapter ^8.3.0` |
| **AI Integration** | Google Gemini (`@google/genai ^3.9.0`) + Zod `^4.3.6` structured output validation |
| **Auth, Email & Billing** | Passport JWT (`@nestjs/jwt ^11.0.2`), Argon2 `^0.44.0`, Nodemailer `^10.6.6`, Stripe `^22.0.2` |
| **Infrastructure & CI/CD** | Docker & Docker Compose, Nginx (`nginx/nginx.conf`), GitHub Actions (`.github/workflows/ci.yml`), Jest `30`, Supertest |

---

## Architecture Overview

AgoraFlow runs as a **Modular Monolith** split cleanly into an HTTP/WebSocket API process (`backend/src/main.ts` → `AppModule`), an isolated BullMQ background worker process (`backend/src/worker.ts` → `WorkerModule`), and the Next.js 15 App Router frontend (`frontend/`).

```mermaid
flowchart TD
    Client["Next.js 15 App Router Frontend (:3001)"]
    API["NestJS 11 API + Socket.IO Gateway (:3000)"]
    Worker["NestJS BullMQ Worker Process"]
    PG[("PostgreSQL 16 (30 Tables, 15 Migrations)")]
    Redis[("Redis 7 (Cache, Throttle, BullMQ, Pub/Sub)")]
    Gemini["Google Gemini API (@google/genai)"]
    Stripe["Stripe Billing & Webhooks"]
    SMTP["SMTP Server (Nodemailer)"]
    Disk[("Local Attachments (uploads/)")]

    Client -- "REST /api/v1 & WS /socket.io" --> API
    API --> PG
    API --> Redis
    API --> Disk
    API --> Stripe
    API --> SMTP
    Redis -- "AI / Governance / Notification Queues" --> Worker
    Worker --> PG
    Worker --> Gemini
    Worker --> SMTP
```

Deep-dive diagrams and flows (System, Backend, Frontend, Auth/RBAC, Governance Lifecycle, Chat Sequence, AI Pipeline, and Production Docker/Nginx):
- [System Architecture & Diagrams](docs/ARCHITECTURE.md)
- [Backend Developer Guide](docs/backend-dev.md)
- [System Design Overview](docs/system-design.md)

---

## Database Overview

PostgreSQL 16 stores **30 TypeORM entities** governed strictly by **15 sequential migrations** (`synchronize: false`).

```mermaid
erDiagram
    users ||--o{ memberships : "joins"
    organizations ||--o{ memberships : "contains"
    organizations ||--o{ organization_subgroups : "defines"
    memberships ||--o{ membership_subgroups : "assigned"
    organization_subgroups ||--o{ membership_subgroups : "groups"
    organizations ||--o{ proposals : "owns"
    proposals ||--o{ proposal_comments : "has"
    proposals ||--o{ proposal_votes : "tallies"
    proposals ||--o{ governance_events : "audits"
    proposals ||--o{ proposal_ai_suggestions : "analyzes"
    proposals ||--o| projects : "converts to"
    projects ||--o{ project_milestones : "defines"
    projects ||--o{ tasks : "tracks"
    organizations ||--o{ chat_rooms : "hosts"
    chat_rooms ||--o{ chat_messages : "stores"
    chat_rooms ||--o{ chat_read_states : "tracks unread"
    organizations ||--|| subscriptions : "subscribes"
```

Full table schemas, columns, foreign keys, partial unique indexes, cascades, and migrations live in [Database Design](docs/DATABASE-DESIGN.md).

---

## Installation and Setup

### Prerequisites
- **Node.js 20 LTS** and **npm**
- **Docker** (used automatically by `backend/scripts/ensure-local-infra.cjs` for local PostgreSQL 16 & Redis 7) or local PostgreSQL 16 + Redis 7 services

### Local Development Quick Start

```bash
# 1. Clone repository
git clone https://github.com/Mayank-coder30/AgoraFlow.git
cd AgoraFlow

# 2. Install backend & frontend dependencies
cd backend && npm ci
cd ../frontend && npm ci

# 3. Configure environment files
cd ../backend
cp .env.example .env
# Edit backend/.env: set a 32+ character JWT_SECRET, plus optional GEMINI_API_KEY, SMTP_*, and STRIPE_* keys
```

Start the database, run migrations, and launch all three processes:

```bash
# 4. Run database migrations (starts Docker Postgres + Redis automatically if needed)
cd backend
npm run migration:run

# 5. Terminal 1 — NestJS API + Socket.IO server (http://localhost:3000)
npm run start:dev

# 6. Terminal 2 — BullMQ background worker (AI analysis, voting deadline close, alert emails)
npm run start:worker:dev

# 7. Terminal 3 — Next.js frontend (http://localhost:3001)
cd ../frontend
npm run dev
```

Verify health check: `GET http://localhost:3000/api/v1/health`

Full Docker Compose & production deployment documentation lives in [Deployment & Developer Guide](docs/DEPLOYMENT-AND-DEV.md).

---

## Environment Variables

- **Backend (`backend/.env`):** Configured from [`backend/.env.example`](backend/.env.example) and validated at boot with Joi (`backend/src/config/env.validation.ts`). Required for startup: `JWT_SECRET` (min 32 chars) plus PostgreSQL (`DB_*`) and Redis (`REDIS_*`) connection values; optional keys enable Google Gemini (`GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_TIMEOUT_MS`), SMTP (`SMTP_*`), and Stripe (`STRIPE_*`).
- **Frontend (`frontend/.env.local`):** Supports `NEXT_PUBLIC_API_URL` (default `http://localhost:3000`) and `NEXT_PUBLIC_SOCKET_URL` (default `http://localhost:3000`).
- **Production (`docker-compose.prod.yml`):** Template in [`.env.production.example`](.env.production.example).

Complete variable tables, defaults, and troubleshooting notes live in [Deployment & Developer Guide](docs/DEPLOYMENT-AND-DEV.md).

---

## API and Real-Time Communication

- **REST API Reference (`/api/v1`):** All 15 controllers across Auth, Organizations/Subgroups/Invites, Proposals, Discussions, Voting, Gemini AI, Projects/Milestones, Tasks/Dependencies, Attachments, Chats, Notifications, Activity, Analytics, Billing/Webhooks, and Health are documented in [API Reference](docs/API-REFERENCE.md). *(Note: Swagger/OpenAPI is not currently configured.)*
- **Socket.IO & Group/Subgroup Chat (`/socket.io`):** Connection authentication, room authorization (`user:*`, `org:*`, `proposal:*`, `chat:*`), real-time events, cursor pagination, unread tracking, and instant membership revocation are documented in [Real-Time & Chat Architecture](docs/REALTIME-AND-CHAT.md).

---

## Testing, Security Audits & Troubleshooting

```bash
# Backend checks (lint, npm audit, Jest unit/integration tests, Nest build & artifact verification)
cd backend
npm run ci:local

# Individual backend commands
npm run lint:check
npm audit --audit-level=high
npm test
npm run build

# Frontend checks
cd frontend
npm run type-check
npm run lint
npm run build
npm audit --audit-level=high
```

- **Security & CI:** Role/permission guards, tenant/chat isolation, Stripe webhook security, CI workflow structure, and live `npm audit` counts (`0` high/critical across both packages; `20` dev/CLI-only moderate advisories remaining in backend, `0` in frontend) are documented in [Security & CI/CD](docs/SECURITY-AND-CI.md).
- **Troubleshooting:** Fixes for local PostgreSQL port conflicts, Docker startup (`npm run infra:up`), Gmail SMTP App Passwords, unconfigured Gemini AI states, and stale `.next` dev chunks are covered in [Deployment & Developer Guide](docs/DEPLOYMENT-AND-DEV.md#7-troubleshooting).

---

## Documentation Index

| Document | Description |
| :--- | :--- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System, backend, frontend, auth, governance, AI, and deployment diagrams |
| [docs/DATABASE-DESIGN.md](docs/DATABASE-DESIGN.md) | Complete Mermaid ER diagram, 30 PostgreSQL entities, indexes, and 15 migrations |
| [docs/API-REFERENCE.md](docs/API-REFERENCE.md) | All REST endpoints, guards, permissions, DTO rules, and error codes |
| [docs/REALTIME-AND-CHAT.md](docs/REALTIME-AND-CHAT.md) | Socket.IO gateway, Redis adapter, Group/Subgroup Chat sequence & unread logic |
| [docs/SECURITY-AND-CI.md](docs/SECURITY-AND-CI.md) | Security architecture, live `npm audit` status, and GitHub Actions CI details |
| [docs/DEPLOYMENT-AND-DEV.md](docs/DEPLOYMENT-AND-DEV.md) | Setup, full env reference, Docker/Nginx, codebase discrepancies & troubleshooting |
| [docs/product-brief.md](docs/product-brief.md) | Product summary, target users, and implemented scope |
| [docs/system-design.md](docs/system-design.md) | Multi-tenancy, transaction boundaries, and consistency model |
| [docs/backend-dev.md](docs/backend-dev.md) | Backend engineering standards, module boundaries, and event safety rules |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Branching, PR guidelines, code style, and issue templates |

---

## License & Acknowledgements

Licensed under the MIT License — see [`LICENSE`](LICENSE) for full text (`Copyright (c) 2026 engmaryamameen` and `Copyright (c) 2026 Mayank`).

### Acknowledgements

AgoraFlow is built upon the open-source TaskForge project, originally created by engmaryamameen.

Original repository: https://github.com/engmaryamameen/TaskForge

The original project is licensed under the MIT License. Its original copyright and license notices have been retained.

AgoraFlow includes additional modifications, integrations, features and original contributions.
