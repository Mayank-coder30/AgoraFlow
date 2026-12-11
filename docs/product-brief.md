# AgoraFlow — Product Brief

> **Tagline:** Ideas. Decisions. Execution.

## 1. Problem Statement

Modern teams struggle with fragmented tools across decision-making, real-time communication, and execution. Proposals live in chat threads or docs, votes run in separate poll tools, and approved initiatives must be manually reconstructed into project trackers — creating data silos and operational lag.

## 2. Solution

**AgoraFlow** (*Ideas. Decisions. Execution.*) is a multi-tenant AI-powered collaborative decision-making and project-management SaaS platform that unifies the complete lifecycle inside one workspace:

`Proposal → Discussion → AI Analysis → Voting → Decision → Project → Tasks → Execution`

Alongside governance and execution, AgoraFlow includes real-time **Group & Subgroup Chat**, server-side **Analytics**, **Stripe Billing & Quotas**, and live **Socket.IO Notifications**.

## 3. Target Users

- Product organizations & engineering teams
- Startups and software agencies
- Remote and hybrid teams
- Community and committee-governed organizations using subgroup permissions

## 4. Core Implemented Capabilities

### Workspace & Access Management
- Multi-tenant organizations with workspace switching
- Subgroups (`organization_subgroups`, `membership_subgroups`) with targeted proposal visibility and subgroup-restricted voting options
- Role-based access control (`Admin`, `Member`) & 21 granular permissions
- Email invitations and configurable multi-use shareable invite links (`max_uses`, expiry, resend, revoke)

### Proposals, Discussions, Voting & Governance
- 8-stage proposal workflow (`draft → submitted → discussion → voting → review → approved / rejected → implemented`)
- Threaded proposal comments with async AI sentiment classification
- `Yes` / `No` / `Abstain` voting with quorum percentage, approval thresholds, automated BullMQ voting deadline closure, and governance audit timelines

### Google Gemini AI Intelligence (Human-in-the-Loop)
- Automated proposal summary and category tagging
- Comment sentiment analysis (`positive`, `negative`, `neutral`, `uncategorized`)
- Admin readiness briefs (`readiness_brief`) and project/task breakdown previews (`project_breakdown`)
- Executive workspace analytics reports (`analytics_reports`)
- Mandatory human confirmation (`convert-to-project`) before creating projects or tasks

### Project & Task Execution
- Projects, milestones, progress tracking, Kanban board (`@dnd-kit`), and cross-project task filters
- DAG task dependencies with cycle detection and completion blocking
- File attachments (up to 5 MB) on proposals and tasks
- Immutable organization activity logs and real-time in-app notifications

### Real-Time Group & Subgroup Chat
- Automatic per-organization group chat room and per-subgroup private chat rooms derived strictly from memberships
- PostgreSQL-persisted message history with cursor pagination, idempotent client sends (`clientMessageId`), per-user unread counters, and immediate Socket.IO eviction on membership removal

### Billing & Quotas
- Seeded plans (`Free`, `Pro`, `Enterprise`) with Stripe Checkout, Customer Portal, webhook idempotency, invoice history, and monthly AI job quota enforcement

## 5. High-Level Architecture & References

| Layer | Technology |
| :--- | :--- |
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Backend | NestJS 11 modular monolith + isolated BullMQ worker entrypoint |
| Database | PostgreSQL 16 (TypeORM `synchronize: false`, 30 tables, 15 migrations) |
| Cache & Queues | Redis 7 + BullMQ (`ai`, `governance`, `activity`, `notifications` queues) |
| Real-Time | Socket.IO (`AppGateway` + Redis Pub/Sub adapter) |
| AI Provider | Google Gemini (`@google/genai`) + Zod structured validation |
| Storage | Local filesystem abstraction (`LocalStorageService` under `uploads/`, via `IStorageService`) |
| Infra & CI | Docker Compose, Nginx reverse proxy, GitHub Actions |

Detailed architecture, database design, API endpoints, Socket.IO events, security audits, and local setup guides live in:
- [ARCHITECTURE.md](ARCHITECTURE.md)
- [DATABASE-DESIGN.md](DATABASE-DESIGN.md)
- [API-REFERENCE.md](API-REFERENCE.md)
- [REALTIME-AND-CHAT.md](REALTIME-AND-CHAT.md)
- [SECURITY-AND-CI.md](SECURITY-AND-CI.md)
- [DEPLOYMENT-AND-DEV.md](DEPLOYMENT-AND-DEV.md)
