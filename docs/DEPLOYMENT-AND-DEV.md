# AgoraFlow — Local Development, Deployment & Troubleshooting Guide

> **Verified Against:** `package.json` scripts (`backend/` and `frontend/`), `backend/src/config/env.validation.ts`, `backend/scripts/`, `docker-compose.yml`, `docker-compose.prod.yml`, `nginx/nginx.conf`, and `scripts/`.

---

## 1. Prerequisites

- **Node.js 20 LTS** (matches `backend/Dockerfile` `node:20-alpine` and `.github/workflows/ci.yml`; note `@google/genai@3.9.0` declares `engines.node >=22.0.0`, producing a harmless `EBADENGINE` warning on Node 20).
- **npm** (`package-lock.json` v3).
- **Docker Desktop / Docker Engine** (recommended for local PostgreSQL 16 + Redis 7 via `docker-compose.yml` or `npm run infra:up`), OR locally installed PostgreSQL 16 + Redis 7.
- Optional external credentials:
  - **Google Gemini API Key** (`GEMINI_API_KEY`) for AI summaries, sentiment, readiness briefs, project breakdowns & executive reports.
  - **Stripe Test/Live Keys** (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, price IDs) for Pro/Enterprise checkout & webhooks.
  - **SMTP Credentials** (e.g., Gmail App Password or local Mailpit on port `1025`) for verification, invitation & password-reset emails.

---

## 2. Environment Variables Reference

### 2.1 Backend (`AgoraFlow/backend/.env`)

Validated on boot by Joi (`backend/src/config/env.validation.ts`). Copy `backend/.env.example` to `backend/.env` and configure:

| Variable | Required? | Default / Example | Purpose |
| :--- | :--- | :--- | :--- |
| `PORT` | Optional | `3000` | HTTP API + Socket.IO server port |
| `NODE_ENV` | Optional | `development` | `development \| production \| test` (enables `pino-pretty` when `development`) |
| `DB_HOST` | Optional | `localhost` | PostgreSQL host |
| `DB_PORT` | Optional | `5432` | PostgreSQL port |
| `DB_USERNAME` | Optional | `postgres` | PostgreSQL user |
| `DB_PASSWORD` | Optional | `postgres` | PostgreSQL password |
| `DB_NAME` | Optional | `taskforge` | PostgreSQL database name |
| `DB_SSL` | Optional | `false` | Enable TLS (`true` for Neon / cloud Postgres) |
| `DB_SSL_REJECT_UNAUTHORIZED` | Optional | `true` | Set `false` only if cloud cert verification fails |
| `REDIS_HOST` | Optional | `localhost` | Redis host |
| `REDIS_PORT` | Optional | `6379` | Redis port |
| `REDIS_PASSWORD` | Optional | *(empty)* | Redis auth password |
| `REDIS_TLS` | Optional | `false` | Enable TLS (`true` for Upstash etc.) |
| `JWT_SECRET` | **Required** | *(min 32 chars)* | Signing secret for JWT access & refresh tokens |
| `ACCESS_TOKEN_TTL` | Optional | `15m` | Access JWT TTL |
| `REFRESH_TOKEN_TTL` | Optional | `7d` | Refresh token session TTL |
| `FRONTEND_URL` | Optional | `http://localhost:3001` | Used for email links, Stripe redirects & default CORS origin |
| `CORS_ORIGINS` | Optional | *(empty)* | Comma-separated CORS origin allowlist (overrides `[FRONTEND_URL]`) |
| `STRIPE_SECRET_KEY` | Optional | *(empty)* | Enables Stripe Checkout/Portal (free local fallback if unset) |
| `STRIPE_WEBHOOK_SECRET` | Optional | *(empty)* | Stripe webhook signing secret (`whsec_...`) |
| `STRIPE_PRICE_ID_PRO` | Optional | *(empty)* | Stripe Price ID for `pro` plan |
| `STRIPE_PRICE_ID_ENTERPRISE` | Optional | *(empty)* | Stripe Price ID for `enterprise` plan |
| `SMTP_HOST` | Optional | `localhost` | Outbound SMTP host (`smtp.gmail.com` in `.env.example`) |
| `SMTP_PORT` | Optional | `587` | SMTP port (`1025` enables unauthenticated Mailpit/dev capture) |
| `SMTP_SECURE` | Optional | `false` | TLS (`true` for port `465`) |
| `SMTP_USER` | Optional | *(empty)* | SMTP username |
| `SMTP_PASS` | Optional | *(empty)* | SMTP password / App Password |
| `SMTP_FROM` | Optional | `AgoraFlow <noreply@agoraflow.io>` | Email sender header |
| `GEMINI_API_KEY` | Optional | *(empty)* | Google Gemini API key (disables AI jobs cleanly if unset) |
| `GEMINI_MODEL` | Optional | `gemini-2.5-flash` | Gemini model identifier |
| `AI_TIMEOUT_MS` | Optional | `20000` | Gemini request abort timeout (`5000`–`60000` ms) |

### 2.2 Frontend (`AgoraFlow/frontend/.env.local`)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:3000` | Base URL for Axios requests (`${NEXT_PUBLIC_API_URL}/api/v1`) |
| `NEXT_PUBLIC_SOCKET_URL` | `http://localhost:3000` | Socket.IO server URL (`/socket.io` path) |

---

## 3. Local Setup & Running the Stack

```bash
# 1. Install dependencies
cd AgoraFlow/backend && npm ci
cd ../frontend && npm ci

# 2. Configure environment files
cd ../backend && cp .env.example .env
# Edit backend/.env: set a 32+ char JWT_SECRET, plus optional GEMINI_API_KEY / SMTP / STRIPE keys

# 3. Start PostgreSQL & Redis + run all 15 migrations
# Note: `prestart:dev`, `prestart:worker:dev`, and `premigration:run` automatically
# run `node scripts/ensure-local-infra.cjs` to start Docker Desktop & `docker compose up -d postgres redis` if needed!
npm run migration:run

# 4. Terminal 1 — Start API + Socket.IO server (:3000)
npm run start:dev

# 5. Terminal 2 — Start BullMQ Worker (AI jobs, voting deadline sweeps, alert emails)
cd AgoraFlow/backend
npm run start:worker:dev

# 6. Terminal 3 — Start Next.js Frontend (:3001)
cd AgoraFlow/frontend
npm run dev
```

Verify API health:
`GET http://localhost:3000/api/v1/health` → `{"status":"ok","info":{"database":{"status":"up"},"redis":{"status":"up"}}}`

---

## 4. Build, Lint, Audit & Test Commands

```bash
# Backend checks (matches CI + local aggregate)
cd AgoraFlow/backend
npm run ci:local        # runs lint:check, npm audit --audit-level=high, npm test, nest build, verify-build.mjs
npm run test:cov        # Jest unit/integration coverage

# Frontend checks
cd AgoraFlow/frontend
npm run type-check      # tsc --noEmit
npm run lint            # next lint
npm run build           # next build
npm audit --audit-level=high
```

---

## 5. Docker & Production Deployment (`docker-compose*.yml`, `nginx/`)

### Local Full-Stack Backend via Docker Compose
`AgoraFlow/docker-compose.yml` defines `postgres`, `redis`, `migrate`, `api`, and `worker`.

```bash
cd AgoraFlow
docker compose up -d postgres redis
```

### Production Stack (`docker-compose.prod.yml` + `scripts/deploy.sh`)
- Configure `AgoraFlow/.env.production` from `.env.production.example`.
- `scripts/deploy.sh <tag>` pulls GHCR images, starts containers, polls `http://localhost/health` (proxied by Nginx `nginx/nginx.conf` to `api:3000/api/v1/health`), checks `worker` logs for `"Worker process started"`, and appends `<timestamp> <tag>` to `.deploy-history`.
- `scripts/rollback.sh` reads the previous tag from `.deploy-history` and re-runs `deploy.sh`.
- `backend/Dockerfile` starts the API container with `scripts/start-api-prod.sh`, which automatically runs `node scripts/migrate-prod.cjs` before `exec node dist/main`.

---

## 6. Known Configuration & Codebase Discrepancies

The following discrepancies were observed verbatim during repository inspection and are documented here rather than silently altered:

1. **`migrate` Service Command in Compose Files:** Both `docker-compose.yml` and `docker-compose.prod.yml` define `command: ["node", "dist/run-migrations.js"]` on the `migrate` service, whereas the compiled TypeORM production migration script is `backend/scripts/migrate-prod.cjs` (`npm run migration:run:prod`). (Note: `api` containers built from `backend/Dockerfile` already run `migrate-prod.cjs` via `start-api-prod.sh`.)
2. **Missing Env Example Entries:** `backend/.env.example` and `.env.production.example` omit `GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_TIMEOUT_MS`, and `CORS_ORIGINS`; `frontend/.env.example` does not yet exist (`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`).
3. **`frontend/package.json` vs Early Specs:** `frontend/package.json` uses Tailwind CSS 4 + custom UI components (`src/components/ui/`) and does not install `@radix-ui/*` or `@playwright/test`; there is no `test` script in `frontend/package.json` yet.
4. **Legacy Script Banner:** `scripts/deploy.sh` line 13 prints `"==> Deploying TaskForge with tag: $TAG"`.

---

## 7. Troubleshooting

| Symptom | Root Cause | Resolution |
| :--- | :--- | :--- |
| `ECONNREFUSED 127.0.0.1:5432` or `password authentication failed for user "postgres"` | Docker Desktop / `postgres` container stopped, or a conflicting local Windows PostgreSQL service is bound to port `5432` | Run `npm run infra:up` (uses `ensure-local-infra.cjs`), or stop any conflicting local PostgreSQL instance and start Docker `postgres` + `redis` |
| AI cards show `"Gemini AI is not configured on this server"` (`503 AI_NOT_CONFIGURED`) | `GEMINI_API_KEY` is blank in `backend/.env`, or `worker` process was not restarted after adding it | Add `GEMINI_API_KEY` to `backend/.env` and restart both `start:dev` and `start:worker:dev` |
| Emails not arriving in real inbox | `SMTP_USER` / `SMTP_PASS` are empty (`MailService` logs a warning and skips sending) or Gmail password instead of App Password is used | Set `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_USER`, and a Gmail App Password in `backend/.env` |
| Next.js dev error `Cannot find module './vendor-chunks/next.js'` or `ChunkLoadError` | Stale `.next` build cache during Next.js dev recompilation | Stop `next dev`, delete `frontend/.next`, and restart `npm run dev` |
| Chat/live updates missing (`[Socket] Connection error`) | Backend API not running on `:3000` or user email unverified | Ensure `npm run start:dev` is healthy and user is logged in with a verified email |
