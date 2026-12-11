# AgoraFlow — Database Design & Schema Reference

> **Database Engine:** PostgreSQL 16 (`uuid-ossp` extension enabled)  
> **ORM & Migration Strategy:** TypeORM `^0.3.28` (`0.3.31` resolved) with `synchronize: false` across all environments and 15 chronological TypeORM migrations (`backend/src/infrastructure/database/migrations/`).  
> **Source of Truth:** Verified directly against all **30 TypeORM entities** in `backend/src/modules/*/entities/*.entity.ts` and all **15 migration files**.

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    users ||--o{ email_verification_tokens : "has"
    users ||--o{ password_reset_tokens : "has"
    users ||--o{ refresh_tokens : "holds"
    users ||--o{ memberships : "joins"
    users ||--o{ organizations : "creates"

    organizations ||--o{ memberships : "contains"
    organizations ||--o{ organization_subgroups : "defines"
    organizations ||--o{ invites : "issues"
    organizations ||--o{ proposals : "owns"
    organizations ||--o{ projects : "owns"
    organizations ||--o{ tasks : "scopes"
    organizations ||--o{ chat_rooms : "hosts"
    organizations ||--o{ activities : "audits"
    organizations ||--|| subscriptions : "subscribes"
    organizations ||--|| organization_usage : "tracks"
    organizations ||--o{ billing_invoices : "billed"
    organizations ||--o{ analytics_reports : "generates"

    memberships ||--o{ membership_subgroups : "assigned"
    organization_subgroups ||--o{ membership_subgroups : "groups"
    organization_subgroups ||--o{ proposals : "scopes"
    organization_subgroups ||--o| chat_rooms : "has room"

    proposals ||--o{ proposal_comments : "discusses"
    proposals ||--o{ proposal_votes : "tallies"
    proposals ||--o{ governance_events : "logs"
    proposals ||--o{ proposal_ai_suggestions : "receives"
    proposals ||--o| projects : "converts to"

    projects ||--o{ project_milestones : "defines"
    projects ||--o{ tasks : "contains"
    project_milestones ||--o{ tasks : "groups"

    tasks ||--o{ task_dependencies : "blocked by / blocks"

    chat_rooms ||--o{ chat_messages : "stores"
    chat_rooms ||--o{ chat_read_states : "tracks read"
    chat_messages ||--o{ chat_read_states : "cursor"

    plans ||--o{ subscriptions : "defines"
    users ||--o{ notifications : "receives"
```

---

## 2. Database Tables (30 Verified Entities)

### 2.1 Identity & Authentication (`users`, `auth`)

| Table | Primary Key | Key Columns | Constraints & Indexes | Cascades |
| :--- | :--- | :--- | :--- | :--- |
| `users` | `id` (uuid) | `email`, `password_hash`, `first_name`, `last_name`, `email_verified_at` (timestamptz, nullable), `status` (`active` \| `suspended`), `current_organization_id` (uuid, nullable), `created_at`, `updated_at` | `UNIQUE(email)`, `INDEX(email)` | — |
| `email_verification_tokens` | `id` (uuid) | `user_id` (FK → `users.id`), `token_hash`, `expires_at` (timestamptz), `used_at` (timestamptz, nullable), `created_at` | `UNIQUE(token_hash)`, `INDEX(user_id)` | `user_id` `ON DELETE CASCADE` |
| `password_reset_tokens` | `id` (uuid) | `user_id` (FK → `users.id`), `token_hash`, `expires_at` (timestamptz), `used_at` (timestamptz, nullable), `created_at` | `UNIQUE(token_hash)`, `INDEX(user_id)` | `user_id` `ON DELETE CASCADE` |
| `refresh_tokens` | `id` (uuid) | `user_id` (FK → `users.id`), `token_hash`, `family_id` (uuid), `device` (nullable), `ip` (nullable), `expires_at`, `revoked_at` (nullable), `created_at` | — | `user_id` `ON DELETE CASCADE` |

---

### 2.2 Multi-Tenancy, Subgroups & Invitations (`organizations`)

| Table | Primary Key | Key Columns | Constraints & Indexes | Cascades |
| :--- | :--- | :--- | :--- | :--- |
| `organizations` | `id` (uuid) | `name`, `slug`, `description` (nullable), `restrict_voting_to_subgroup` (bool, default `false`), `default_quorum_percentage` (int, default `0`), `default_approval_threshold` (int, default `50`), `created_by` (FK → `users.id`), `created_at`, `updated_at` | `UNIQUE(slug)`, `INDEX(slug)` | `created_by` `NO ACTION` |
| `memberships` | `id` (uuid) | `user_id` (FK → `users.id`), `organization_id` (FK → `organizations.id`), `role` (varchar, default `'member'`), `created_at` | `UNIQUE(user_id, organization_id)` | Both FKs `ON DELETE CASCADE` |
| `organization_subgroups` | `id` (uuid) | `organization_id` (FK → `organizations.id`), `name` (varchar 100), `description` (text, nullable), `created_by` (FK → `users.id`), `created_at`, `updated_at` | `UNIQUE(organization_id, name)`, `INDEX(organization_id)` | `organization_id` `CASCADE` |
| `membership_subgroups` | `id` (uuid) | `membership_id` (FK → `memberships.id`), `subgroup_id` (FK → `organization_subgroups.id`), `organization_id` (FK → `organizations.id`), `created_at` | `UNIQUE(membership_id, subgroup_id)`, `INDEX(organization_id, subgroup_id)` | All 3 FKs `ON DELETE CASCADE` |
| `invites` | `id` (uuid) | `organization_id` (FK → `organizations.id`), `email` (nullable), `token_hash`, `role` (default `'member'`), `max_uses` (int, default `1`), `uses_count` (int, default `0`), `expires_at`, `used_at` (nullable), `revoked_at` (timestamptz, nullable), `created_by` (FK → `users.id`), `created_at` | Partial `UNIQUE(organization_id, email) WHERE used_at IS NULL AND revoked_at IS NULL AND email IS NOT NULL` (`IDX_active_invite_per_org_email`) | `organization_id` `CASCADE` |

---

### 2.3 Governance, Proposals, Discussions & Voting (`proposals`, `comments`, `voting`, `ai`)

| Table | Primary Key | Key Columns | Constraints & Indexes | Cascades / Soft Delete |
| :--- | :--- | :--- | :--- | :--- |
| `proposals` | `id` (uuid) | `organization_id` (FK), `subgroup_id` (FK, nullable), `creator_id` (FK), `title` (255), `description` (text), `problem_statement` (nullable), `expected_benefits` (nullable), `priority_level` (varchar 20, default `'medium'`), `estimated_cost` (nullable), `estimated_impact` (nullable), `stage` (varchar 30, default `'submitted'`), `voting_starts_at`, `voting_ends_at`, `quorum_percentage`, `approval_threshold`, `decision_notes`, `decided_by` (FK), `decided_at`, `ai_summary`, `ai_category`, `ai_status` (default `'pending'`), `created_at`, `updated_at`, `deleted_at` | `INDEX(organization_id, stage, created_at)`, `INDEX(organization_id, creator_id, created_at)`, `INDEX(organization_id, subgroup_id)`, partial `INDEX(voting_ends_at) WHERE stage = 'voting' AND deleted_at IS NULL`, partial `INDEX(organization_id, stage, decided_at)` | `organization_id` `CASCADE`; `subgroup_id` & `decided_by` `SET NULL`; soft delete (`deleted_at`) |
| `proposal_comments` | `id` (uuid) | `organization_id` (FK), `proposal_id` (uuid), `author_id` (FK), `content` (text), `sentiment` (varchar 20, default `'pending'`), `created_at`, `updated_at`, `deleted_at` | `INDEX(organization_id, proposal_id, created_at)` | `organization_id` & DB FK `proposal_id` `CASCADE`; soft delete (`deleted_at`) |
| `governance_events` | `id` (uuid) | `organization_id` (FK), `proposal_id` (FK), `actor_id` (FK, nullable), `event_type` (varchar 50), `metadata` (jsonb), `created_at` | `INDEX(organization_id, proposal_id, created_at)` | `organization_id` & `proposal_id` `CASCADE`; `actor_id` `SET NULL` |
| `proposal_votes` | `id` (uuid) | `organization_id` (FK), `proposal_id` (uuid), `user_id` (FK), `vote_type` (varchar 16: `'yes' \| 'no' \| 'abstain'`), `created_at`, `updated_at` | `UNIQUE(proposal_id, user_id)`, `INDEX(organization_id, proposal_id, vote_type)` | `organization_id`, `proposal_id`, `user_id` all `ON DELETE CASCADE` |
| `proposal_ai_suggestions` | `id` (uuid) | `organization_id` (FK), `proposal_id` (FK), `suggestion_type` (varchar 40), `payload` (jsonb), `model` (varchar 60), `prompt_tokens`, `completion_tokens`, `status` (varchar 20, default `'pending_review'`), `confirmed_by` (FK, nullable), `confirmed_at` (nullable), `created_project_id` (uuid, nullable), `created_at`, `updated_at` | `INDEX(organization_id, proposal_id, suggestion_type, status)` | `organization_id` & `proposal_id` `CASCADE`; `confirmed_by` & `created_project_id` `SET NULL` |

---

### 2.4 Projects, Milestones, Tasks & Attachments (`projects`, `tasks`, `attachments`)

| Table | Primary Key | Key Columns | Constraints & Indexes | Cascades / Soft Delete |
| :--- | :--- | :--- | :--- | :--- |
| `projects` | `id` (uuid) | `organization_id` (FK), `name`, `description` (nullable), `created_by` (FK), `source_proposal_id` (uuid, nullable), `created_at`, `updated_at`, `deleted_at` | `UNIQUE(source_proposal_id)`, `INDEX(organization_id, created_at)` | `organization_id` `CASCADE`; `source_proposal_id` `SET NULL`; soft delete |
| `project_milestones` | `id` (uuid) | `organization_id` (FK), `project_id` (FK), `title` (200), `description` (nullable), `due_date` (date, nullable), `status` (`'open' \| 'completed'`), `created_by` (FK), `created_at`, `updated_at` | `INDEX(organization_id, project_id)` | `organization_id` & `project_id` `CASCADE` |
| `tasks` | `id` (uuid) | `project_id` (FK), `milestone_id` (uuid, nullable), `organization_id` (FK), `title`, `description` (nullable), `status` (default `'todo'`), `priority` (default `'medium'`), `assigned_to` (FK, nullable), `due_date` (date, nullable), `created_by` (FK), `created_at`, `updated_at`, `deleted_at` | `INDEX(organization_id, project_id, created_at)`, `INDEX(organization_id, status)`, `INDEX(organization_id, assigned_to)`, `INDEX(organization_id, due_date)`, `INDEX(organization_id, milestone_id)`, partial active status index | `project_id` & `organization_id` `CASCADE`; `milestone_id` `SET NULL`; soft delete |
| `task_dependencies` | `id` (uuid) | `organization_id` (FK), `task_id` (FK), `depends_on_task_id` (FK), `created_by` (FK), `created_at` | `UNIQUE(task_id, depends_on_task_id)`, `INDEX(organization_id, depends_on_task_id)` | `organization_id`, `task_id`, `depends_on_task_id` `ON DELETE CASCADE` |
| `attachments` | `id` (uuid) | `organization_id` (FK), `entity_type` (`'proposal' \| 'task'`), `entity_id` (uuid), `uploaded_by` (FK), `original_name` (255), `mime_type` (120), `size_bytes` (int), `storage_key` (500), `created_at`, `deleted_at` | `UNIQUE(storage_key)`, `INDEX(organization_id, entity_type, entity_id, created_at)` | `organization_id` & `uploaded_by` `CASCADE`; soft delete |

---

### 2.5 Real-Time Group & Subgroup Chat (`chat`)

| Table | Primary Key | Key Columns | Constraints & Indexes | Cascades |
| :--- | :--- | :--- | :--- | :--- |
| `chat_rooms` | `id` (uuid) | `organization_id` (FK), `type` (`'group' \| 'subgroup'`), `subgroup_id` (FK, nullable), `last_message_at` (timestamptz, nullable), `created_at`, `updated_at` | `CHECK((type='group' AND subgroup_id IS NULL) OR (type='subgroup' AND subgroup_id IS NOT NULL))`, `UNIQUE(organization_id) WHERE type='group'`, `UNIQUE(subgroup_id) WHERE type='subgroup'`, `INDEX(organization_id, last_message_at DESC NULLS LAST)` | `organization_id` & `subgroup_id` `CASCADE` |
| `chat_messages` | `id` (uuid) | `chat_room_id` (FK), `organization_id` (FK), `sender_id` (FK), `content` (text), `client_message_id` (varchar 64, nullable), `created_at` (timestamptz), `updated_at` (timestamptz) | Partial `UNIQUE(chat_room_id, sender_id, client_message_id) WHERE client_message_id IS NOT NULL`, `INDEX(chat_room_id, created_at DESC, id DESC)` | `chat_room_id`, `organization_id`, `sender_id` all `ON DELETE CASCADE` |
| `chat_read_states` | `id` (uuid) | `chat_room_id` (FK), `user_id` (FK), `last_read_message_id` (FK, nullable), `last_read_at` (timestamptz), `updated_at` | `UNIQUE(chat_room_id, user_id)`, `INDEX(user_id, chat_room_id)` | `chat_room_id` & `user_id` `CASCADE`; `last_read_message_id` `SET NULL` |

---

### 2.6 Activity, Notifications & Analytics (`activity`, `notifications`, `analytics`)

| Table | Primary Key | Key Columns | Constraints & Indexes | Cascades |
| :--- | :--- | :--- | :--- | :--- |
| `activities` | `id` (uuid) | `organization_id` (FK), `event_type`, `entity_type`, `entity_id` (uuid), `payload` (jsonb), `triggered_by` (FK), `created_at` | `INDEX(organization_id, created_at)`, `INDEX(triggered_by, created_at)` | `organization_id` `CASCADE` |
| `notifications` | `id` (uuid) | `userId` (FK), `organizationId` (uuid), `type` (50), `title` (255), `message` (text, nullable), `entityType` (50, nullable), `entityId` (uuid, nullable), `read` (bool, default `false`), `actorId` (FK, nullable), `createdAt` | `INDEX(userId)`, `INDEX(userId, read)`, `INDEX(userId, createdAt)` | `userId` `CASCADE`; `actorId` `SET NULL` *(Note: columns use camelCase names in PostgreSQL)* |
| `analytics_reports` | `id` (uuid) | `organization_id` (FK), `generated_by` (FK), `window_days` (int, default `30`), `report` (jsonb), `model` (60), `prompt_tokens`, `completion_tokens`, `created_at` | `INDEX(organization_id, created_at)` | Both FKs `ON DELETE CASCADE` |

---

### 2.7 Billing, Quotas & Webhooks (`billing`)

| Table | Primary Key | Key Columns | Constraints & Indexes | Cascades |
| :--- | :--- | :--- | :--- | :--- |
| `plans` | `id` (varchar) | `name`, `price_monthly` (int cents), `max_members` (int), `max_projects` (int), `max_ai_jobs_monthly` (int, default `25`), `features` (jsonb) | Seeded rows: `free` (\$0, 5m, 3p, 25 AI), `pro` (\$29, 50m, 50p, 250 AI), `enterprise` (\$99, 500m, 500p, 2500 AI) | — |
| `subscriptions` | `id` (uuid) | `organization_id` (FK), `plan_id` (FK → `plans.id`), `status` (default `'active'`), `stripe_customer_id`, `stripe_subscription_id` (nullable), `current_period_start`, `current_period_end`, `grace_period_ends_at`, `cancel_at_period_end` (bool), `entitlements_version` (int, default `1`), `created_at`, `updated_at` | `UNIQUE(organization_id)`, `UNIQUE(stripe_customer_id)`, `UNIQUE(stripe_subscription_id)` | `organization_id` `CASCADE` |
| `organization_usage` | `id` (uuid) | `organization_id` (FK), `projects_count` (int), `members_count` (int), `tasks_count` (int), `ai_jobs_monthly_count` (int), `usage_period_start` (timestamptz), `updated_at` | `UNIQUE(organization_id)` | `organization_id` `CASCADE` |
| `billing_invoices` | `id` (uuid) | `organization_id` (FK), `stripe_invoice_id`, `stripe_subscription_id` (nullable), `amount_due`, `amount_paid`, `currency`, `status`, `hosted_invoice_url`, `invoice_pdf`, `period_start`, `period_end`, `paid_at`, `created_at` | `UNIQUE(stripe_invoice_id)`, `INDEX(organization_id, created_at)` | `organization_id` `CASCADE` |
| `processed_webhooks` | `id` (uuid) | `stripe_event_id`, `event_type`, `processed_at` | `UNIQUE(stripe_event_id)`, `INDEX(stripe_event_id)` | — |

---

## 3. Application Enums (`backend/src/shared/enums/`)

| Enum / Constant | Values |
| :--- | :--- |
| `Role` | `admin`, `member` |
| `ProposalStage` | `draft`, `submitted`, `discussion`, `voting`, `review`, `approved`, `rejected`, `implemented` |
| `ProposalPriority` | `low`, `medium`, `high`, `critical` |
| `CommentSentiment` | `pending`, `positive`, `negative`, `neutral`, `uncategorized` |
| `ProposalAiStatus` | `pending`, `processing`, `completed`, `failed` |
| `VoteType` | `yes`, `no`, `abstain` |
| `AiSuggestionType` | `project_breakdown`, `readiness_brief`, `discussion_digest` |
| `AiSuggestionStatus` | `pending_review`, `accepted`, `dismissed`, `superseded`, `failed` |
| `TaskStatus` | `todo`, `in_progress`, `done` |
| `TaskPriority` | `low`, `medium`, `high`, `urgent` |
| `ChatRoomType` | `group`, `subgroup` |

---

## 4. Migration History (15 Migrations)

| # | Migration Class & File | Summary |
| :--- | :--- | :--- |
| 1 | `InitialSchema1776114672180` | `users`, `organizations`, `memberships`, `invites`, `refresh_tokens` |
| 2 | `AddProjectsTasksActivities1776762803865` | `projects`, `tasks`, `activities` |
| 3 | `AddSoftDeleteAndFixIndexes1776763250545` | `deleted_at` columns & composite indexes on `projects` and `tasks` |
| 4 | `IndexActivityTriggeredBy1776763432603` | Index `(triggered_by, created_at)` on `activities` |
| 5 | `AddBillingTables1776871250146` | `plans` (seeded), `subscriptions`, `processed_webhooks`, `organization_usage` |
| 6 | `CreateNotificationsTable1777000000000` | `notifications` table + indexes |
| 7 | `EmailVerificationAndPasswordReset1778010000000` | `users.email_verified_at` replacing boolean flag; `email_verification_tokens`, `password_reset_tokens` |
| 8 | `OrgSubgroupsSettingsAndMultiUseInvites1778020000000` | Org governance defaults, `max_uses`/`uses_count`/`revoked_at` on `invites`, `organization_subgroups`, `membership_subgroups` |
| 9 | `CreateProposalsCommentsGovernanceEvents1778030000000` | `proposals`, `proposal_comments`, `governance_events` + voting deadline partial index |
| 10 | `CreateProposalVotes1778040000000` | `proposal_votes` with `UNIQUE(proposal_id, user_id)` |
| 11 | `CreateProposalAiSuggestionsAndQuotas1778050000000` | `proposal_ai_suggestions`, AI monthly quota columns & plan seeds (`ai_analysis: true`) |
| 12 | `ProjectMilestonesDependenciesAndProposalLink1778060000000` | `projects.source_proposal_id`, `project_milestones`, `tasks.milestone_id`, `task_dependencies` |
| 13 | `CreateAnalyticsReportsAndIndexes1778070000000` | `analytics_reports` + partial analytics indexes |
| 14 | `CreateAttachmentsAndBillingInvoices1778080000000` | `billing_invoices`, `attachments` |
| 15 | `CreateChatTables1778090000000` | `chat_rooms`, `chat_messages`, `chat_read_states` + backfill for existing orgs & subgroups |
