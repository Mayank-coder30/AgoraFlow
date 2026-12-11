# AgoraFlow — REST API Reference

> **Global Prefix:** `/api/v1` (configured in `backend/src/main.ts`)  
> **Swagger / OpenAPI Status:** Not currently configured in `backend/src/main.ts` (`@nestjs/swagger` is not installed). This document serves as the verified endpoint reference generated directly from all NestJS controllers and DTOs.

---

## 1. Request Headers & Response Envelopes

### Authentication & Tenant Context Headers
- `Authorization: Bearer <accessToken>` — Required on all endpoints except those marked `@Public()`.
- `x-organization-id: <uuid>` — Used on all `@OrgScoped()` endpoints (validated with `isUUID()`). If omitted, `OrgMembershipGuard` falls back to `users.current_organization_id`; if still unset, returns `400 ORG_NOT_FOUND`.

### Standard JSON Response Envelope (`ResponseTransformInterceptor`)
- **Single resource / action:**
  ```json
  { "success": true, "data": { ... } }
  ```
- **Paginated list (`{ data, meta }` returned by services):**
  ```json
  { "success": true, "data": [ ... ], "meta": { "page": 1, "total": 42 } }
  ```
- **Binary Download:** `GET /api/v1/attachments/:id/download` returns a raw `StreamableFile` with `Content-Type`, `Content-Disposition`, and `X-Content-Type-Options: nosniff` (bypasses JSON wrapping).
- **Error Envelope (`AppExceptionFilter`):**
  ```json
  { "success": false, "error": { "code": "ERROR_CODE", "message": "Human readable message" } }
  ```
  - Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` rejects unknown fields with `400 VALIDATION_ERROR` and optional `details: string[]`.
  - Terminus `503` error payloads on `/api/v1/health` are preserved directly for health probes.

---

## 2. Authentication & Profile (`/api/v1/auth`)

Controller: `AuthController`. (`UsersController` defines `@Controller('users')` with no HTTP routes; profile read/update lives under `/auth/me`.)

| Method | Route | Access & Throttle | Request DTO / Rules | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | `@Public()`, `10 req/min` | Body (`RegisterDto`): `email` (email), `password` (8–128 chars), `firstName` (1–100), `lastName` (1–100) | Creates user (`Argon2` hash) and sends 24h SHA-256 verification link via SMTP |
| `POST` | `/auth/login` | `@Public()`, `10 req/min` | Body (`LoginDto`): `email`, `password` | Verifies active + email-verified account; returns `{ accessToken, refreshToken, user }` |
| `POST` | `/auth/verify-email` | `@Public()` | Body (`VerifyEmailDto`): `token` (min 32 chars) | Marks email verified & logs session tokens |
| `POST` | `/auth/resend-verification-email` | `@Public()`, `5 req/min` | Body (`ResendVerificationDto`): `email` | Issues a fresh verification token (anti-enumeration safe handling) |
| `POST` | `/auth/forgot-password` | `@Public()`, `5 req/min` | Body (`ForgotPasswordDto`): `email` | Sends 1h reset link if user exists |
| `POST` | `/auth/reset-password` | `@Public()`, `10 req/min` | Body (`ResetPasswordDto`): `token` (min 32), `password` (8–128) | Updates password hash & revokes active refresh sessions |
| `POST` | `/auth/refresh` | `@Public()` | Body (`RefreshTokenDto`): `refreshToken` | Rotates refresh token (`familyId`); revokes whole family on reuse detection |
| `GET` | `/auth/me` | Authenticated | — | Returns authenticated `UserResponseDto` (never includes `passwordHash`) |
| `PATCH` | `/auth/me` | Authenticated | Body (`UpdateProfileDto`): `firstName?`, `lastName?` (1–100) | Updates user display name & clears user cache |
| `POST` | `/auth/logout` | Authenticated | Body (`RefreshTokenDto`): `refreshToken` | Revokes refresh token session |

---

## 3. Organizations, Members, Subgroups & Invites

### Organizations (`/api/v1/organizations`)

| Method | Route | Guards / Permissions | Request Body | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/organizations` | Authenticated | `CreateOrganizationDto`: `name` (max 100) | Creates org, Admin membership, active org switch, Free billing subscription & group chat room |
| `GET` | `/organizations` | Authenticated | — | Lists organizations the user belongs to |
| `POST` | `/organizations/switch` | Authenticated | `SwitchOrganizationDto`: `organizationId` (UUID) | Sets `users.current_organization_id` after verifying membership |
| `GET` | `/organizations/current` | `@OrgScoped()`, `ORG_READ` | — | Current organization profile & governance defaults |
| `GET` | `/organizations/my-permissions` | `@OrgScoped()`, `ORG_READ` | — | Returns `{ organizationId, role, permissions[] }` |
| `PATCH` | `/organizations/current/settings` | `@OrgScoped()`, `ADMIN`, `ORG_UPDATE_SETTINGS` | `UpdateOrgSettingsDto`: `name?` (2–100), `description?` (max 500), `restrictVotingToSubgroup?` (bool), `defaultQuorumPercentage?` (0–100), `defaultApprovalThreshold?` (1–100) | Updates org metadata & governance defaults |

### Members & Subgroups (`/api/v1/organizations/*`)

| Method | Route | Guards / Permissions | Request Body / Params | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/organizations/members` | `@OrgScoped()`, `ORG_READ` | — | Lists members + assigned subgroups |
| `PATCH` | `/organizations/members/:memberId/role` | `@OrgScoped()`, `ADMIN`, `ORG_MANAGE_MEMBERS` | Param `memberId` (UUID); `UpdateMemberRoleDto`: `role` (`admin` \| `member`) | Changes role; prevents demoting last Admin (`409`/`400 LAST_ADMIN_CANNOT_BE_MODIFIED`) |
| `DELETE` | `/organizations/members/:memberId` | `@OrgScoped()`, `ORG_READ` | Param `memberId` (UUID) | Removes member (Admin for others, or self-leave), evicts `org:` & `chat:` Socket.IO rooms |
| `PATCH` | `/organizations/members/:memberId/subgroups` | `@OrgScoped()`, `ADMIN`, `ORG_MANAGE_SUBGROUPS` | Param `memberId` (UUID); `AssignMemberSubgroupsDto`: `subgroupIds` (UUID[] max 50) | Replaces member's subgroup assignments & updates chat room access/eviction |
| `GET` | `/organizations/subgroups` | `@OrgScoped()`, `ORG_READ` | — | Lists organization subgroups |
| `POST` | `/organizations/subgroups` | `@OrgScoped()`, `ADMIN`, `ORG_MANAGE_SUBGROUPS` | `CreateSubgroupDto`: `name` (2–100), `description?` (max 500) | Creates subgroup + dedicated subgroup `chat_room` |
| `PATCH` | `/organizations/subgroups/:subgroupId` | `@OrgScoped()`, `ADMIN`, `ORG_MANAGE_SUBGROUPS` | Param `subgroupId` (UUID); `UpdateSubgroupDto` | Updates subgroup name/description |
| `DELETE` | `/organizations/subgroups/:subgroupId` | `@OrgScoped()`, `ADMIN`, `ORG_MANAGE_SUBGROUPS` | Param `subgroupId` (UUID) | Deletes subgroup and cascades subgroup chat room |

### Invitations (`/api/v1/organizations/invites` & `/api/v1/invitations`)

| Method | Route | Guards / Permissions | Request / Query / Body | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/organizations/invites` | `@OrgScoped()`, `ORG_VIEW_INVITES` | — | Lists pending non-revoked invites |
| `POST` | `/organizations/invites` | `@OrgScoped()`, `ADMIN`, `ORG_INVITE_MEMBERS`, `@RequireLimit('members')` | `CreateInviteDto`: `email`, `role?` | Sends email invitation (SMTP) |
| `POST` | `/organizations/invites/share-link` | `@OrgScoped()`, `ADMIN`, `ORG_INVITE_MEMBERS`, `@RequireLimit('members')` | `CreateShareInviteDto`: `role?`, `maxUses?` (1–500), `expiresInDays?` (1–30) | Generates multi-use shareable invite link |
| `POST` | `/organizations/invites/:inviteId/resend` | `@OrgScoped()`, `ADMIN`, `ORG_INVITE_MEMBERS` | Param `inviteId` (UUID) | Rotates token & re-sends email invitation |
| `DELETE` | `/organizations/invites/:inviteId` | `@OrgScoped()`, `ADMIN`, `ORG_INVITE_MEMBERS` | Param `inviteId` (UUID) | Revokes invite (`revoked_at`) |
| `GET` | `/invitations/validate` | `@Public()` | Query: `token` | Validates invite token & returns organization summary |
| `POST` | `/invitations/accept` | Authenticated | `AcceptInviteDto`: `token` | Joins organization, invalidates membership cache, triggers billing count increment |

---

## 4. Proposals, Discussions, Voting & AI (`/api/v1/proposals`)

### Proposals (`ProposalsController`)

| Method | Route | Guards / Permissions | Query / Body DTO | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/proposals` | `@OrgScoped()`, `PROPOSAL_CREATE` | `CreateProposalDto`: `title` (max 255), `description` (max 10000), `problemStatement?` (5000), `expectedBenefits?` (5000), `priorityLevel?` (`low\|medium\|high\|critical`), `estimatedCost?` (120), `estimatedImpact?` (255), `subgroupId?` (UUID), `stage?` (`draft\|submitted`) | Creates proposal; auto-enqueues AI summary if `submitted` |
| `GET` | `/proposals` | `@OrgScoped()`, `PROPOSAL_READ` | `ListProposalsDto` (extends `PaginationDto`): `stage?`, `subgroupId?`, `priorityLevel?`, `search?` (200), `mine?` (bool) | Paginated org/subgroup-scoped proposals |
| `GET` | `/proposals/:id` | `@OrgScoped()`, `PROPOSAL_READ` | Param `id` (UUID) | Proposal details + computed user action `permissions` |
| `PATCH` | `/proposals/:id` | `@OrgScoped()`, `PROPOSAL_UPDATE` | Param `id` (UUID); `UpdateProposalDto` (nullable clears optional text/subgroup) | Updates proposal content (creator in early stage or Admin) |
| `POST` | `/proposals/:id/transition` | `@OrgScoped()`, `PROPOSAL_READ` (creator can submit draft; other transitions require Admin) | `TransitionProposalDto`: `stage`, `votingEndsAt?` (ISO8601), `quorumPercentage?` (0–100), `approvalThreshold?` (1–100), `decisionNotes?` (2000) | Advances governance stage, schedules voting deadline job, records `governance_events` |
| `POST` | `/proposals/:id/convert-to-project` | `@OrgScoped()`, `ADMIN`, `PROJECT_CREATE`, `LimitGuard`, `@RequireLimit('projects')` | `ConvertProposalDto`: `name` (200), `description?` (2000), `suggestionId?` (UUID), `createMilestone?` (bool), `milestoneTitle?`, `milestoneDueDate?`, `tasks` (`ConvertProposalTaskDto[]`, min 1, max 30: `title`, `description?`, `priority?`, `assignedTo?`, `dueDate?`, `estimatedDaysFromStart?`) | Atomically creates Project + Milestone + Confirmed Tasks, marks AI suggestion `accepted`, moves proposal to `implemented` |
| `DELETE` | `/proposals/:id` | `@OrgScoped()`, `PROPOSAL_DELETE` | Param `id` (UUID) | Soft-deletes proposal |
| `GET` | `/proposals/:id/timeline` | `@OrgScoped()`, `PROPOSAL_READ` | Query: `PaginationDto` (`page`, `limit`) | Lists `governance_events` audit timeline |

### Discussions / Comments (`CommentsController`)

| Method | Route | Guards / Permissions | Query / Body DTO | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/proposals/:proposalId/comments` | `@OrgScoped()`, `PROPOSAL_READ` | Query: `PaginationDto` | Lists discussion comments with sentiment tags |
| `POST` | `/proposals/:proposalId/comments` | `@OrgScoped()`, `COMMENT_CREATE` | `CreateCommentDto`: `content` (max 2000) | Adds comment & enqueues `ai:comment-sentiment` |
| `PATCH` | `/proposals/:proposalId/comments/:commentId` | `@OrgScoped()`, `COMMENT_CREATE` | `UpdateCommentDto`: `content` (max 2000) | Author edits own comment (discussion active) |
| `DELETE` | `/proposals/:proposalId/comments/:commentId` | `@OrgScoped()`, `COMMENT_CREATE` | Params `proposalId`, `commentId` | Author or Admin soft-deletes comment |

### Voting (`VotingController`)

| Method | Route | Guards / Permissions | Body DTO | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/proposals/:proposalId/vote` | `@OrgScoped()`, `PROPOSAL_READ` | — | Returns current user's vote, eligibility, and updates expired voting windows lazily |
| `POST` | `/proposals/:proposalId/vote` | `@OrgScoped()`, `PROPOSAL_VOTE` | `CastVoteDto`: `voteType` (`yes \| no \| abstain`) | Casts or changes user's vote (idempotent upsert, respects subgroup voting setting) |
| `GET` | `/proposals/:proposalId/results` | `@OrgScoped()`, `PROPOSAL_READ` | — | Returns tallies, turnout %, quorum met boolean, approval %, and decision recommendation |

### Proposal AI Intelligence (`AiController`)

| Method | Route | Guards / Permissions | Response | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/proposals/:proposalId/ai/suggestions` | `@OrgScoped()`, `PROPOSAL_READ` | `200 OK` | Returns AI configuration status, summary/category, latest `readiness_brief`, `project_breakdown`, and monthly quota |
| `POST` | `/proposals/:proposalId/ai/analyze` | `@OrgScoped()`, `PlanGuard`, `@RequirePlan('ai_analysis')`, `AI_TRIGGER` | `202 Accepted` | Enqueues `ai:summarize-proposal` |
| `POST` | `/proposals/:proposalId/ai/readiness-brief` | `@OrgScoped()`, `PlanGuard`, `@RequirePlan('ai_analysis')`, `ADMIN`, `AI_TRIGGER` | `202 Accepted` | Enqueues `ai:readiness-brief` |
| `POST` | `/proposals/:proposalId/ai/suggest-project` | `@OrgScoped()`, `PlanGuard`, `@RequirePlan('ai_analysis')`, `ADMIN`, `AI_TRIGGER` | `202 Accepted` | Enqueues `ai:suggest-project` (requires `approved` stage) |
| `POST` | `/proposals/:proposalId/ai/suggestions/:suggestionId/dismiss` | `@OrgScoped()`, `ADMIN`, `PROPOSAL_MANAGE_STAGE` | `201/200` | Marks suggestion as `dismissed` |

---

## 5. Projects, Milestones, Tasks & Attachments

### Projects & Milestones (`ProjectsController`)

| Method | Route | Guards / Permissions | Query / Body DTO | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/projects` | `@OrgScoped()`, `PROJECT_CREATE`, `LimitGuard`, `@RequireLimit('projects')` | `CreateProjectDto`: `name` (max 200), `description?` (2000) | Creates project |
| `GET` | `/projects` | `@OrgScoped()` | `ListProjectsDto` (`page`, `limit`, `search?`) | Paginated organization projects |
| `GET` | `/projects/:id` | `@OrgScoped()` | Param `id` (UUID) | Project detail |
| `GET` | `/projects/:id/progress` | `@OrgScoped()` | Param `id` (UUID) | Task status counts & completion progress |
| `PATCH` | `/projects/:id` | `@OrgScoped()`, `PROJECT_UPDATE` | `UpdateProjectDto` | Updates project |
| `DELETE` | `/projects/:id` | `@OrgScoped()`, `ADMIN`, `PROJECT_DELETE` | Param `id` (UUID) | Soft-deletes project |
| `GET` | `/projects/:id/milestones` | `@OrgScoped()` | Param `id` (UUID) | Lists milestones |
| `POST` | `/projects/:id/milestones` | `@OrgScoped()`, `PROJECT_UPDATE` | `CreateMilestoneDto`: `title` (200), `description?` (2000), `dueDate?` | Creates milestone |
| `PATCH` | `/projects/:id/milestones/:milestoneId` | `@OrgScoped()`, `PROJECT_UPDATE` | `UpdateMilestoneDto` (`status?: 'open' \| 'completed'`) | Updates milestone |
| `DELETE` | `/projects/:id/milestones/:milestoneId` | `@OrgScoped()`, `PROJECT_UPDATE` | Params `id`, `milestoneId` | Deletes milestone (`tasks.milestone_id` set null) |

### Tasks & Dependencies (`TasksController`)

| Method | Route | Guards / Permissions | Query / Body DTO | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/projects/:projectId/tasks` | `@OrgScoped()`, `TASK_CREATE` | `CreateTaskDto`: `title` (300), `description?` (5000), `status?` (`todo\|in_progress\|done`), `priority?` (`low\|medium\|high\|urgent`), `assignedTo?`, `dueDate?`, `milestoneId?` | Creates task |
| `GET` | `/projects/:projectId/tasks` | `@OrgScoped()` | `TaskFilterDto`: `search?`, `status?`, `priority?`, `assignedTo?`, `milestoneId?`, `dueBefore?`, `dueAfter?`, `page?`, `limit?` | Project tasks list |
| `GET` | `/tasks` | `@OrgScoped()` | `TaskFilterDto` | Organization-wide filtered tasks |
| `GET` | `/tasks/:id` | `@OrgScoped()` | Param `id` (UUID) | Task detail |
| `PATCH` | `/tasks/:id` | `@OrgScoped()`, `TASK_UPDATE` | `UpdateTaskDto` (nullable `assignedTo`, `milestoneId`) | Updates task (enforces dependency blockers) |
| `DELETE` | `/tasks/:id` | `@OrgScoped()`, `TASK_DELETE` | Param `id` (UUID) | Soft-deletes task |
| `GET` | `/tasks/:id/dependencies` | `@OrgScoped()` | Param `id` (UUID) | Lists upstream blockers & blocked tasks |
| `POST` | `/tasks/:id/dependencies` | `@OrgScoped()`, `TASK_UPDATE` | `AddTaskDependencyDto`: `dependsOnTaskId` (UUID) | Adds dependency (rejects cycles with `TASK_DEPENDENCY_CYCLE`) |
| `DELETE` | `/tasks/:id/dependencies/:dependsOnTaskId` | `@OrgScoped()`, `TASK_UPDATE` | Params `id`, `dependsOnTaskId` | Removes dependency |

### Attachments (`AttachmentsController`)

| Method | Route | Guards | Request | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/attachments/upload` | `@OrgScoped()`, `FileInterceptor('file')` | Query (`AttachmentEntityQueryDto`): `entityType` (`proposal\|task`), `entityId` (UUID); `multipart/form-data` `file` | Validates size (≤ 5 MB) & allowed MIME types (`png, jpeg, webp, gif, pdf, txt, csv, md, json, docx, xlsx, pptx`); saves locally under `uploads/` |
| `GET` | `/attachments` | `@OrgScoped()` | Query: `AttachmentEntityQueryDto` | Lists attachments for proposal/task |
| `GET` | `/attachments/:id/download` | `@OrgScoped()` | Param `id` (UUID) | Streams binary file with safe `Content-Disposition` |
| `DELETE` | `/attachments/:id` | `@OrgScoped()` | Param `id` (UUID) | Soft-deletes metadata & removes file |

---

## 6. Chats, Notifications, Activity, Analytics, Billing & Health

### Chats (`ChatController`) — User-Scoped Across Authorized Memberships

*(Note: Chat routes intentionally do NOT use `@OrgScoped()`, so users see all group & subgroup chats across every organization they belong to; server-side membership checks enforce room & subgroup isolation on every request.)*

| Method | Route | Request / Query / Body | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/chats/rooms` | — | Ensures group/subgroup rooms exist, returns sorted `ChatRoomSummaryResponse[]` with member counts, last message & per-user unread counts |
| `GET` | `/chats/unread-count` | — | Returns `{ count }` total unread across accessible rooms |
| `GET` | `/chats/rooms/:roomId` | Param `roomId` (UUID) | Room summary (403 if non-member or outside subgroup) |
| `GET` | `/chats/rooms/:roomId/messages` | Param `roomId`; Query (`ListChatMessagesDto`): `beforeId?` (UUID), `limit?` (1–100, default 50) | Cursor-paginated chronological message slice `{ messages, hasMore, nextCursor }` |
| `POST` | `/chats/rooms/:roomId/messages` | `SendChatMessageDto`: `content` (non-empty, max 4000), `clientMessageId?` (max 64) | Persists message (idempotent on `clientMessageId`), updates `last_message_at` & sender read state, broadcasts `chat.message_created` & `chat.rooms_updated` (`201 Created`) |
| `POST` | `/chats/rooms/:roomId/read` | `MarkChatReadDto`: `lastReadMessageId?` (UUID) | Upserts `chat_read_states` & emits `chat.read` (`200 OK`) |

### Notifications (`NotificationsController`) & Activity (`ActivityController`)

| Method | Route | Guards / Permissions | Query / Params | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/notifications` | Authenticated | Query: `PaginationDto` | User's notifications list |
| `GET` | `/notifications/unread-count` | Authenticated | — | Returns `{ count }` unread notifications |
| `POST` | `/notifications/:id/read` | Authenticated | Param `id` (UUID) | Marks single notification read |
| `POST` | `/notifications/read-all` | Authenticated | — | Marks all user's notifications read |
| `GET` | `/activity` | `@OrgScoped()`, `ACTIVITY_VIEW` | `ActivityFilterDto`: `entityType?` (`project\|task\|member\|organization\|invite\|user`), `entityId?`, `triggeredBy?`, `page?`, `limit?` | Organization activity audit feed |

### Analytics (`AnalyticsController`)

| Method | Route | Guards / Permissions | Query | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/analytics/overview` | `@OrgScoped()`, `ACTIVITY_VIEW` | `days?` (7–365, default 14) | Workspace KPIs, trends, AI usage & plan status |
| `GET` | `/analytics/projects` | `@OrgScoped()`, `ACTIVITY_VIEW` | — | Per-project completion, overdue & milestone metrics |
| `GET` | `/analytics/governance` | `@OrgScoped()`, `ACTIVITY_VIEW` | `days?` (7–365, default 90) | Approval/rejection trends, participation & sentiment (subgroup-aware) |
| `GET` | `/analytics/ai-report` | `@OrgScoped()`, `ACTIVITY_VIEW` | — | Latest persisted `AnalyticsReport`, Gemini status & quota |
| `POST` | `/analytics/ai-report` | `@OrgScoped()`, `PlanGuard`, `@RequirePlan('ai_analysis')`, `ADMIN`, `AI_TRIGGER` | `days?` (7–365, default 30) | Generates & stores structured Gemini Executive Analytics Report (consumes 1 AI job quota) |

### Billing & Stripe Webhooks (`BillingController`, `WebhookController`)

| Method | Route | Guards / Permissions | Body / Headers | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/billing/plans` | `@OrgScoped()` | — | Lists `plans` (`free`, `pro`, `enterprise`) |
| `GET` | `/billing/subscription` | `@OrgScoped()`, `BILLING_VIEW` | — | Self-heals/returns active subscription + `stripeConfigured` flag |
| `GET` | `/billing/invoices` | `@OrgScoped()`, `BILLING_VIEW` | Query: `PaginationDto` | Persisted `billing_invoices` history |
| `POST` | `/billing/reconcile` | `@OrgScoped()`, `ADMIN`, `BILLING_MANAGE` | — | Recomputes usage counters from source tables |
| `GET` | `/billing/entitlements` | `@OrgScoped()`, `BILLING_VIEW` | — | Cached plan limits, features & usage snapshot |
| `GET` | `/billing/usage` | `@OrgScoped()`, `BILLING_VIEW` | — | Current `organization_usage` counters |
| `POST` | `/billing/checkout-session` | `@OrgScoped()`, `ADMIN`, `BILLING_MANAGE` | `CreateCheckoutSessionDto`: `planId` (`pro\|enterprise`) | Creates Stripe Checkout URL (`503 BILLING_NOT_CONFIGURED` if Stripe unset) |
| `POST` | `/billing/portal-session` | `@OrgScoped()`, `ADMIN`, `BILLING_MANAGE` | — | Creates Stripe Customer Portal URL (`return_url` → `/billing`) |
| `POST` | `/billing/webhooks/stripe` | `@Public()` | Raw body + header `stripe-signature` | Verifies Stripe HMAC signature & processes idempotently via `processed_webhooks` |

### Health (`HealthController`)

| Method | Route | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | `@Public()` | NestJS Terminus ping for PostgreSQL (`database`) and Redis (`redis`) |
