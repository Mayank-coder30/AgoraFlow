# AgoraFlow — Security Architecture, Dependency Audit & CI/CD

> **Scope:** Documents implemented authentication, authorization, tenant/chat isolation, input/upload/webhook protections, live `npm audit` remediation results, and GitHub Actions CI workflows verified directly against `AgoraFlow`.

---

## 1. Authentication & Token Lifecycle

| Control | Verified Implementation |
| :--- | :--- |
| **Password Hashing** | `argon2` (`argon2 ^0.44.0`) inside `AuthService.register` / `resetPassword` |
| **Access Tokens** | Short-lived JWTs (`ACCESS_TOKEN_TTL=15m`, `JWT_SECRET` ≥ 32 chars validated at startup via Joi) |
| **Refresh Token Rotation** | Opaque 32-byte random tokens stored as SHA-256 hashes in `refresh_tokens` with `family_id`; re-using a previously rotated/revoked token revokes the entire token family |
| **Email Verification** | Required before login & WebSocket access (`emailVerifiedAt != null` checked in `JwtStrategy.validate` & `AppGateway.handleConnection`); 24h single-use SHA-256 token |
| **Password Reset** | 1h single-use SHA-256 token in `password_reset_tokens`; invalidates active refresh tokens upon reset |
| **Credential Stripping** | `UserResponseDto.fromEntity` and explicit column projections prevent returning `passwordHash` or token hashes in API responses or `cache:user:{userId}` Redis cache |

---

## 2. Authorization, Tenant Isolation & Global Guard Order

Registered in `backend/src/app.module.ts` in strict sequential order:

1. **`JwtAuthGuard`** — Validates `Bearer` token unless route is marked `@Public()`. Populates `request.user.userId`.
2. **`CustomThrottlerGuard`** — Redis-backed sliding rate limiter (`ThrottlerRedisStorage`), defaulting to **100 requests / 60s** (`@Throttle` tightens auth routes such as `login`/`register` to `10 req/min` and `resend-verification-email`/`forgot-password` to `5 req/min`).
3. **`OrgMembershipGuard`** — Runs on `@OrgScoped()` routes. Validates `x-organization-id` with `isUUID()`, falls back to `users.current_organization_id`, checks per-request memory + Redis cache (`cache:membership:{userId}:{orgId}`, TTL `300s`) + PostgreSQL `memberships`. Rejects non-members with `403 NOT_A_MEMBER`.
4. **`RolesGuard`** — Enforces `@Roles(Role.ADMIN)` where required.
5. **`PermissionsGuard`** — Checks `@RequirePermissions(...)` against the `ROLE_PERMISSIONS` matrix (21 permissions in `backend/src/shared/constants/role-permissions.ts`).
6. **Controller-Level Entitlement Guards (`PlanGuard`, `LimitGuard`)** — Enforce feature flags (`@RequirePlan('ai_analysis')`) and atomic usage limits (`@RequireLimit('projects' | 'members')`).

### Chat & Subgroup Isolation
- **Subgroup Proposals:** Non-admins can only view, comment on, or vote on subgroup-scoped proposals if they belong to that subgroup (`membership_subgroups`).
- **Chat Rooms:** Every REST call (`/chats/rooms/:roomId*`) and Socket.IO room join (`join-chat`) invokes `ChatService.assertUserCanAccessRoom`, validating active organization membership AND subgroup membership for `type = 'subgroup'` rooms.
- **Immediate Eviction:** Removing a member from an org or updating their subgroups immediately triggers `RealtimeListener.handleMemberEvent`, calling `server.in('user:' + userId).socketsLeave(...)` and emitting `chat.access_revoked`.

---

## 3. Input Validation, HTTP Headers, Uploads & Webhooks

- **Global Validation (`main.ts`):** `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` + `ParseUUIDPipe` on UUID route params.
- **SQL Safety:** Parameterized TypeORM query builders and `escapeLikePattern` helper (`backend/src/shared/utils/sql.util.ts`) prevent LIKE wildcard abuse and SQL injection.
- **HTTP Security Headers (`main.ts`):** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cache-Control: no-store, no-cache, must-revalidate, private`, `Pragma: no-cache`, and `etag` disabled.
- **File Uploads (`AttachmentsController` & `AttachmentsService` & `LocalStorageService`):**
  - Enforces max **5 MB** (`MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024`) and a strict 12-type MIME allowlist (`png, jpeg, webp, gif, pdf, txt, csv, md, json, docx, xlsx, pptx`).
  - Sanitizes filenames (`path.basename` + regex whitelist) and verifies resolved disk paths stay inside `uploads/` (`LocalStorageService.resolveSafePath`) to block path traversal.
- **Stripe Webhooks (`WebhookController` & `BillingService`):**
  - NestJS `rawBody: true` preserves raw request bytes for `stripe.webhooks.constructEvent(rawBody, signature, STRIPE_WEBHOOK_SECRET)`.
  - Stores processed event IDs in `processed_webhooks` (`UNIQUE(stripe_event_id)`) for idempotency.

---

## 4. Dependency Security Audit (`npm audit`)

Earlier CI runs failed on `npm audit --audit-level=high` (reporting **51 vulnerabilities** in backend involving `ws`, `engine.io-client`, and `socket.io-adapter` chains, plus high/critical findings in frontend dependencies). Dependencies were remediated using non-forced `npm audit fix`, compatible direct upgrades, and targeted `overrides` while preserving Socket.IO `4.8.3` compatibility.

### Verified Live `npm audit` Status (Current Repository State)

| Workspace | Previous Count | Current Total | Critical | High | Moderate | Low | `--audit-level=high` Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`AgoraFlow/backend`** | 51 (`1 low, 35 mod, 12 high, 3 crit`) | **20** | **0** | **0** | **20** | **0** | **Passes (exit 0)** |
| **`AgoraFlow/frontend`** | 20 (`7 mod, 11 high, 2 crit`) | **0** | **0** | **0** | **0** | **0** | **Passes (exit 0)** |

### Remaining Backend Advisories (`20 moderate`) & Justification
- **Why 20 moderate advisories remain:** Live `npm audit` reports `glob <=14.0.5` and `minimatch 7.0.0 - 11.0.7` reachable only inside dev/CLI dependency chains (`@nestjs/cli`, `jest` / `test-exclude`, and `typeorm` CLI internals). `npm audit` indicates resolving them automatically would force-downgrade/upgrade to `typeorm@1.1.4` (a breaking major rewrite).
- **Remediation overrides currently applied (`package.json`):**
  - **Backend:** Direct upgrade `nodemailer ^10.6.6`; overrides `"engine.io-client": { "ws": "^8.23.2" }` and `"minimatch@3.1.5": { "brace-expansion": "^1.1.21" }`.
  - **Frontend:** Security updates (`next 15.5.29`, `axios 1.22.0`, `sharp 0.35.6`, etc.); overrides `"engine.io-client": { "ws": "^8.23.2" }`, `"next": { "postcss": "^8.5.34" }`, `"minimatch@3.1.5": { "brace-expansion": "^1.1.21" }`.

---

## 5. CI/CD Pipeline (`.github/workflows/ci.yml`)

Triggered on pushes and PRs to `main` (working directory: `AgoraFlow/backend`):

| Job | Needs | Services | Executed Commands |
| :--- | :--- | :--- | :--- |
| `quality` | — | — | `npm ci`, `npm run lint:check`, `npm audit --audit-level=high` |
| `test` | — | Postgres 16-alpine (`taskforge_test`), Redis 7-alpine | `npm ci`, `npm test` |
| `build` | `quality`, `test` | — | `npm ci`, `npm run build`, verifies `dist/main.js`, `dist/worker.js`, `scripts/migrate-prod.cjs`, and compiled `dist/infrastructure/database/migrations/*.js` |
| `docker` | `build` | — | Builds `backend/Dockerfile` and pushes to `ghcr.io/${github.repository_owner}/taskforge-backend` on non-PR `main` commits |

### Known CI Coverage Gaps (Observed in `.github/workflows/ci.yml`)
1. The workflow currently tests and builds **backend only** — there is no GitHub Actions job yet running `frontend` (`npm ci`, `npm run type-check`, `npm run lint`, `npm run build`, `npm audit --audit-level=high`).
2. The pushed GHCR image name still uses legacy slug `taskforge-backend`.
