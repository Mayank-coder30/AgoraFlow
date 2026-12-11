# AgoraFlow — System Architecture

> **Tagline:** Ideas. Decisions. Execution.  
> **Architecture Style:** Multi-Tenant Modular Monolith (`NestJS 11` API + separate `NestJS` BullMQ Worker + `Next.js 15` App Router Frontend)  
> **Last Synchronized With Codebase:** `AgoraFlow/backend` (18 modules, 30 TypeORM entities, 15 migrations) & `AgoraFlow/frontend` (23 App Router routes)

---

## 1. Architectural Principles

AgoraFlow is designed as a **modular monolith** rather than microservices:

1. **Single Deployable API + Worker Pair:** HTTP controllers, WebSocket gateways, and domain services live in `backend/src/modules/*` (`AppModule`), while background queue consumers run in an isolated headless Nest application (`src/worker.ts` → `WorkerModule`).
2. **Strict Module Boundaries:** Modules never import another module's TypeORM repositories or entities directly; cross-module interaction occurs strictly through **exported services** or **EventEmitter2 domain events** (`@OnEvent`).
3. **Database & Storage Truth:** PostgreSQL 16 (via TypeORM with `synchronize: false` and explicit migrations) is the sole primary database; file uploads currently use local disk storage (`LocalStorageService` under `uploads/`, with an `IStorageService` interface abstraction ready for future object storage).
4. **Shared-Database Shared-Schema Multi-Tenancy:** Every tenant-owned record carries `organization_id`, validated by `OrgMembershipGuard` and filtered explicitly in repository queries.
5. **AI Safety & Governance Boundaries:** Google Gemini (`@google/genai`) runs strictly server-side with **Zod** structured schema validation. AI never independently approves or rejects proposals or votes; converting an approved proposal into a project and tasks requires explicit human (Admin) confirmation via `POST /api/v1/proposals/:id/convert-to-project`.

---

## 2. A. High-Level System Architecture

```mermaid
flowchart TD
    Browser["Next.js 15 Frontend (React 19, TanStack Query, Zustand)"]
    Nginx["Nginx Reverse Proxy (Production :80 / :443)"]
    API["NestJS 11 API Server (AppModule :3000)"]
    Worker["NestJS BullMQ Worker Process (WorkerModule)"]
    Gateway["Socket.IO AppGateway + RedisIoAdapter"]
    PG[("PostgreSQL 16 (30 Tables)")]
    Redis[("Redis 7 (Cache, Throttle, BullMQ, Pub/Sub)")]
    Storage[("Local Disk Storage (uploads/)")]
    Gemini["Google Gemini API (@google/genai)"]
    Stripe["Stripe API & Webhooks"]
    SMTP["SMTP Mail Server (Nodemailer)"]

    Browser -- "HTTPS REST /api/v1/*" --> Nginx
    Browser -- "WSS / Polling /socket.io" --> Nginx
    Nginx --> API
    Nginx --> Gateway
    API --- Gateway
    API --> PG
    API --> Redis
    API --> Storage
    API -- "Checkout / Portal" --> Stripe
    Stripe -- "Signed Webhook POST /billing/webhooks/stripe" --> API
    API -- "Transactional / Verification / Invite Emails" --> SMTP
    API -- "Enqueue Jobs (AI, Governance, Notifications)" --> Redis
    Redis -- "Dequeue Jobs" --> Worker
    Worker --> PG
    Worker -- "Gemini Prompts (Zod Validated)" --> Gemini
    Worker -- "Digest / Alert Emails" --> SMTP
    Gateway -- "Redis Pub/Sub" --> Redis
```

**Verified Runtime Entrypoints (`backend/src/`):**
- **HTTP & WebSocket Server (`src/main.ts`):** Attaches global prefix `/api/v1`, security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Cache-Control: no-store`), `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, `AppExceptionFilter`, `ResponseTransformInterceptor`, `Cors` allowlist, and `RedisIoAdapter` for Socket.IO.
- **Background Worker (`src/worker.ts`):** Boots `WorkerModule` with PostgreSQL, Redis, `MailModule`, `ActivityModule`, `ProposalsModule`, `AiModule`, `NotificationsModule`, `OrganizationsModule`, `UsersModule`, and 4 BullMQ workers (`ActivityWorker`, `GovernanceWorker`, `AiWorker`, `NotificationWorker`).

---

## 3. B. Backend Modular Monolith Architecture

```mermaid
flowchart LR
    HTTP["HTTP Request"] --> MW["RequestIdMiddleware"]
    MW --> G1["1. JwtAuthGuard"]
    G1 --> G2["2. CustomThrottlerGuard (Redis 100/min)"]
    G2 --> G3["3. OrgMembershipGuard (x-organization-id)"]
    G3 --> G4["4. RolesGuard (Admin / Member)"]
    G4 --> G5["5. PermissionsGuard (21 Permissions)"]
    G5 --> MG["Route Guards (PlanGuard / LimitGuard)"]
    MG --> CTRL["Controller (ValidationPipe)"]
    CTRL --> SVC["Domain Service (TypeORM Transactions)"]
    SVC --> REPO["Module Repository (Tenant-Scoped Queries)"]
    REPO --> DB[("PostgreSQL 16")]
    SVC -- "Post-Commit" --> BUS["EventEmitter2 Domain Events"]
    SVC -- "Post-Commit" --> Q["QueueService (BullMQ)"]
    BUS --> ACT["ActivityListener (Sync DB Audit)"]
    BUS --> NOTIF["NotificationListener"]
    BUS --> RT["RealtimeListener -> Socket.IO"]
    BUS --> BILL["Billing Listeners (Usage / Init / Sub)"]
    BUS --> AI_L["AiListener -> AI_QUEUE"]
```

### Implemented Backend Modules (`backend/src/modules/`, 18 Modules)

| Domain | Module | Responsibilities |
| :--- | :--- | :--- |
| **Core Auth & Identity** | `auth`, `users` | Registration, Argon2 password hashing, email verification tokens, password reset, JWT access + refresh token rotation with family reuse detection, user profile updates |
| **Multi-Tenancy & RBAC** | `organizations` | Organizations, workspace switching, member management, 21 granular permissions, subgroups, email & share-link invitations |
| **Governance & Collaboration** | `proposals`, `comments`, `voting` | Proposal CRUD, 8-stage workflow state machine, governance timeline audit, threaded discussions, voting & quorum/threshold evaluation, atomic conversion to project |
| **Real-Time & Messaging** | `realtime`, `chat`, `notifications` | Socket.IO `AppGateway` with Redis adapter, persistent group & subgroup chat rooms, cursor pagination, per-user unread tracking, in-app notifications |
| **Execution** | `projects`, `tasks`, `attachments` | Projects, milestones, Kanban tasks, DAG task dependencies (cycle-checked), proposal/task file attachments |
| **Intelligence & Insights** | `ai`, `analytics`, `activity` | Gemini structured outputs (proposal summary/category, comment sentiment, readiness brief, project breakdown, executive analytics report), metrics aggregation, audit log |
| **Monetization & Comms** | `billing`, `mail`, `health` | Stripe subscriptions/checkout/portal, idempotent webhooks, plan feature & usage limit guards, atomic monthly AI quota, SMTP emails, `/health` Terminus checks |

---

## 4. C. Frontend Next.js Architecture

```mermaid
flowchart TD
    AppRouter["Next.js 15 App Router (src/app/)"]
    Providers["App Providers (QueryClient, Socket Sync, ToastProvider)"]
    AuthLayout["Auth Group Layout ((auth)/login, register, auth/*, invite/[token])"]
    DashLayout["DashboardShell Layout (Sidebar, OrgSwitcher, Topbar, CommandPalette)"]
    Features["Feature Modules (src/features/*)"]
    Hooks["TanStack Query Hooks + useSocketEvents"]
    Stores["Zustand Stores (auth.store, notification.store, ui.store)"]
    API["Axios apiClient (JWT + x-organization-id + 401 Refresh Queue)"]
    WS["Socket.IO Client (/socket.io Polling -> WebSocket)"]

    AppRouter --> Providers
    Providers --> AuthLayout
    Providers --> DashLayout
    DashLayout --> Features
    Features --> Hooks
    Hooks --> Stores
    Hooks --> API
    Hooks --> WS
```

### Frontend Routes (`frontend/src/app/`, 23 Page Routes)

- **Public / Auth Routes:** `/login`, `/register`, `/auth/signup`, `/auth/check-email`, `/auth/verify-email`, `/auth/forgot-password`, `/auth/reset-password`, `/invite/[token]`
- **Dashboard Routes (`(dashboard)/`):**
  - `/` — Executive & Workspace Dashboard (KPIs, task composition/trends, upcoming deadlines, recent activity, workspace health)
  - `/proposals`, `/proposals/new`, `/proposals/[id]` — Proposal listing, creation, discussion + sentiment badges, voting, AI readiness/breakdown, stage transitions, conversion to project
  - `/polls` — Active voting polls overview and quick vote access
  - `/chats` — WhatsApp/Telegram-inspired real-time Group & Subgroup Chat interface (room search, unread badges, infinite upward history, optimistic send + retry)
  - `/projects`, `/projects/[id]` — Project catalog, progress bars, milestones CRUD, filtered project tasks
  - `/tasks` — Kanban board (`@dnd-kit`), task list, filters (`status`, `assignee=me`, `due=soon`), details drawer, dependencies & attachments
  - `/organizations` — Organization overview, members, roles, subgroups assignment, invites & share links
  - `/analytics` — Workspace overview, project progress analytics, governance approval trends, Admin Gemini Executive AI Report
  - `/activity` — Organization audit trail with entity filters
  - `/billing`, `/billing/success`, `/billing/cancel` — Subscription plans, Stripe Checkout/Portal, usage quotas, invoice history
  - `/settings` — Profile settings, security/session info, workspace governance settings (quorum, threshold, subgroup-restricted voting)

---

## 5. D. Authentication and Authorization Flow

```mermaid
sequenceDiagram
    actor U as "User (Browser)"
    participant FE as "Next.js Frontend"
    participant API as "AuthController / Guards"
    participant PG as "PostgreSQL"
    participant RD as "Redis Cache"

    U->>FE: "POST Login Credentials"
    FE->>API: "POST /api/v1/auth/login"
    API->>PG: "Verify User, emailVerifiedAt != null, status == active, Argon2 verify"
    PG-->>API: "User + Memberships"
    API->>PG: "Store SHA-256 RefreshToken (familyId)"
    API-->>FE: "{ accessToken (15m), refreshToken (7d), user }"

    U->>FE: "Access Organization Resource"
    FE->>API: "GET /api/v1/proposals (Bearer JWT + x-organization-id)"
    API->>RD: "Lookup cache:user:{userId} (TTL 300s)"
    API->>RD: "Lookup cache:membership:{userId}:{orgId} (TTL 300s)"
    RD-->>API: "Membership { role, permissions }"
    API->>API: "RolesGuard + PermissionsGuard + PlanGuard/LimitGuard"
    API-->>FE: "{ success: true, data: ... }"

    Note over FE,API: "On HTTP 401 (expired accessToken)"
    FE->>API: "POST /api/v1/auth/refresh { refreshToken }"
    API->>PG: "Validate tokenHash; if already revoked -> REVOKE ENTIRE familyId"
    API-->>FE: "New rotated { accessToken, refreshToken }"
```

---

## 6. E. Proposal-to-Execution Governance Workflow

```mermaid
stateDiagram-v2
    [*] --> draft: "Create as Draft"
    [*] --> submitted: "Submit Proposal"
    draft --> submitted: "Creator or Admin"
    submitted --> discussion: "Admin Opens Discussion"
    submitted --> rejected: "Admin Rejects"
    discussion --> voting: "Admin Starts Vote (votingEndsAt required)"
    discussion --> rejected: "Admin Rejects"
    voting --> review: "Admin Closes OR Worker Deadline Sweep"
    review --> approved: "Admin Approves Decision"
    review --> rejected: "Admin Rejects Decision"
    approved --> implemented: "Admin Atomic Convert-to-Project + Confirmed Tasks"
    implemented --> [*]
    rejected --> [*]
```

**Implemented Transition & Automation Rules (`ProposalsService`, `AiListener`, `GovernanceWorker`):**
- **Subgroup Visibility:** Proposals tied to `subgroupId` are visible only to `Role.ADMIN` users and members belonging to that subgroup. Voting can optionally be restricted to subgroup members via `organizations.restrict_voting_to_subgroup`.
- **Automated Background Jobs:**
  - Submitting a proposal triggers `ai:summarize-proposal` (`proposal.ai_status`: `pending -> processing -> completed | failed`).
  - Posting a comment triggers `ai:comment-sentiment`.
  - Entering `voting` schedules a delayed BullMQ job `governance:close-voting` at `votingEndsAt`, backed by a 60-second repeating `governance:sweep-expired-votes` sweep in `GovernanceWorker`.
  - Entering `review` triggers `ai:readiness-brief` (`ProposalAiSuggestion` of type `readiness_brief`).
  - Entering `approved` triggers `ai:suggest-project` (`ProposalAiSuggestion` of type `project_breakdown`).
- **Mandatory Human Confirmation:** `POST /api/v1/proposals/:id/convert-to-project` requires `Role.ADMIN` and at least 1 explicitly confirmed task (`tasks` array min 1, max 30). Inside one PostgreSQL transaction (`SELECT ... FOR UPDATE`), it creates the `Project` (`source_proposal_id`), optional `ProjectMilestone`, confirmed `Task` records, marks any referenced `ProposalAiSuggestion` as `accepted`, and transitions the proposal to `implemented`.

---

## 7. G. AI Processing Architecture

```mermaid
flowchart TD
    Trigger1["Domain Event (AiListener: Proposal Created, Comment Created, Review/Approved Stage)"]
    Trigger2["Manual Admin Request (POST /proposals/:id/ai/* or POST /analytics/ai-report)"]
    Quota["Billing Entitlement & Atomic Monthly AI Quota Check (checkAndIncrementAiJobs)"]
    Queue["BullMQ AI_QUEUE (Redis prefix bull)"]
    Worker["AiWorker (Concurrency 3, Attempts 3, Exponential Backoff)"]
    Prompt["AiPromptService (Structured Instructions)"]
    Gemini["GeminiClientService (@google/genai, Temp 0.2, JSON MIME, Timeout 20s)"]
    Zod["Zod Schema Validation"]
    DB[("PostgreSQL (proposals, proposal_comments, proposal_ai_suggestions, analytics_reports)")]
    RT["EventEmitter2 -> RealtimeListener -> Socket.IO"]

    Trigger1 --> Quota
    Trigger2 --> Quota
    Quota -- "Allowed & GEMINI_API_KEY configured" --> Queue
    Trigger2 -- "POST /analytics/ai-report (Sync)" --> Gemini
    Queue --> Worker
    Worker --> Prompt
    Prompt --> Gemini
    Gemini --> Zod
    Zod --> DB
    DB --> RT
```

**Implemented AI Failure & Fallback Handling:**
- If `GEMINI_API_KEY` is blank, `GeminiClientService.isConfigured()` returns `false`; manual endpoints return HTTP `503 AI_NOT_CONFIGURED`, auto-summaries mark `aiStatus = 'failed'`, and auto-comment sentiments fall back cleanly to `uncategorized`.
- On permanent worker failure after 3 attempts, `AiWorker` invokes `AiOrchestratorService.handlePermanentFailure`, setting `aiStatus = 'failed'` or `sentiment = 'uncategorized'` and emitting `ai.analysis_failed` / `comment.sentiment_updated`.

---

## 8. H. Deployment Architecture (Docker Compose & Nginx)

```mermaid
flowchart TD
    Client["Client Browser"] -- ":80 / :443" --> Nginx["Nginx Container (nginx/nginx.conf)"]
    Nginx -- "/api/* & /health -> /api/v1/health" --> API["API Container (node scripts/migrate-prod.cjs && node dist/main :3000)"]
    Nginx -- "/socket.io/* (WS Upgrade, 86400s timeout)" --> API
    API --> PG[("PostgreSQL 16 (Local Docker or External Neon SSL)")]
    API --> RD[("Redis 7 (Local Docker or External Upstash TLS)")]
    Worker["Worker Container (node dist/worker)"] --> PG
    Worker --> RD
    Migrate["Optional One-Shot Migrate Service"] --> PG
```

- **Important Operational Notes:**
  - `nginx/nginx.conf` proxies only backend API (`/api/`), WebSocket (`/socket.io/`), and `/health` (`/` returns 404). Frontend deployment is configured independently (e.g., Next.js server or Vercel via `frontend/scripts/vercel-ignore-build.sh`).
  - `backend/Dockerfile` (`node:20-alpine`) bundles `scripts/start-api-prod.sh`, which runs `node scripts/migrate-prod.cjs` before `exec node dist/main`.
  - See [DEPLOYMENT-AND-DEV.md](DEPLOYMENT-AND-DEV.md) for verified `docker-compose.yml` / `docker-compose.prod.yml` discrepancies to address before automated `migrate` container use.
