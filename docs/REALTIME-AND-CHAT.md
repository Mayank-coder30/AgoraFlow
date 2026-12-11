# AgoraFlow — Socket.IO & Real-Time Group / Subgroup Chat Architecture

> **Verified Implementation Files:**  
> - `backend/src/modules/realtime/gateway/app.gateway.ts`  
> - `backend/src/modules/realtime/adapters/redis-io.adapter.ts`  
> - `backend/src/modules/realtime/services/realtime.service.ts`  
> - `backend/src/modules/realtime/listeners/realtime.listener.ts`  
> - `backend/src/modules/realtime/types/realtime-events.ts`  
> - `backend/src/modules/chat/services/chat.service.ts` & `backend/src/modules/chat/repositories/chat.repository.ts`  
> - `frontend/src/lib/socket/client.ts` & `frontend/src/lib/socket/events.ts`

---

## 1. Socket.IO Connection & Adapter Configuration

- **Endpoint Path:** `/socket.io` attached directly to the NestJS HTTP server via `RedisIoAdapter` (`backend/src/main.ts`).
- **Scaling Adapter:** Uses `@socket.io/redis-adapter` backed by two Redis Pub/Sub clients (`redis` module connection) so broadcasts work seamlessly across horizontally scaled API instances.
- **CORS Allowlist:** Matches backend HTTP CORS configuration (`CORS_ORIGINS` comma-separated list or `FRONTEND_URL`).
- **Frontend Transports (`frontend/src/lib/socket/client.ts`):** Uses `transports: ['polling', 'websocket']` with `reconnection: true`, `reconnectionAttempts: 10`, `reconnectionDelay: 1000`, `reconnectionDelayMax: 30000`, `timeout: 20_000`.
- **Reconnection Room Re-Sync:** Whenever the client's `connect` event fires after initial connect or reconnect, `frontend/src/lib/socket/client.ts` automatically re-emits `join-org` for `currentOrgId` and `join-chat` for `currentChatRoomId`.

---

## 2. Handshake Authentication & Room Model

### Connection Authentication (`AppGateway.handleConnection`)
1. Client supplies `auth: { token: accessToken }` in the Socket.IO handshake.
2. Backend verifies the JWT signature & expiration using `auth.jwtSecret`.
3. Backend loads the user via `UsersService.findById(decoded.sub)` and confirms `user.status === 'active'` AND `user.emailVerifiedAt != null`.
4. **Failure:** Backend emits `'auth_error'` (`{ message }`) and calls `client.disconnect()`. Frontend listeners clear connection state immediately.
5. **Success:** Stores `client.data.userId = user.id` and auto-joins personal notification/sync room **`user:{userId}`**.

### Server-Side Socket.IO Room Naming Conventions

| Room Pattern | Join Mechanism | Server-Side Authorization Check |
| :--- | :--- | :--- |
| `user:{userId}` | Automatic on valid handshake | Authenticated JWT `sub` |
| `org:{orgId}` | Client emits `join-org` `{ orgId }` | `isUUID(orgId)` + `MembershipsService.getMembership(userId, orgId)` |
| `proposal:{proposalId}` | Client emits `join-proposal` `{ proposalId, orgId? }` | Valid membership + `ProposalsService.findAccessibleForUser(...)` (checks subgroup visibility!) |
| `chat:{roomId}` | Client emits `join-chat` `{ roomId }` | `isUUID(roomId)` + `ChatService.assertUserCanAccessRoom(userId, roomId)` |

### Client-to-Server Events (`@SubscribeMessage`)

| Event Name | Request Payload | Acknowledgement Response |
| :--- | :--- | :--- |
| `join-org` | `{ orgId: string }` | `{ status: 'ok', orgId }` or `{ status: 'error', message }` |
| `leave-org` | `{ orgId: string }` | `{ status: 'ok' }` |
| `join-proposal` | `{ proposalId: string, orgId?: string }` | `{ status: 'ok', proposalId }` or `{ status: 'error', message }` |
| `leave-proposal` | `{ proposalId: string }` | `{ status: 'ok' }` |
| `join-chat` | `{ roomId: string }` | `{ status: 'ok', roomId }` or `{ status: 'error', message }` |
| `leave-chat` | `{ roomId: string }` | `{ status: 'ok' }` |

> Note: Chat messages are **sent via REST** (`POST /api/v1/chats/rooms/:roomId/messages` with validation, DB transaction, and `clientMessageId` idempotency) and **delivered in real time via Socket.IO** (`chat.message_created` & `chat.rooms_updated`). There is no unvalidated client-to-server `send-message` WebSocket handler.

---

## 3. F. Real-Time Group & Subgroup Chat Architecture

```mermaid
sequenceDiagram
    actor A as "User A (Authorized Sender)"
    actor B as "User B (Online Member)"
    participant FE as "Next.js Chat UI"
    participant API as "ChatController / ChatService"
    participant PG as "PostgreSQL"
    participant EV as "EventEmitter2 -> RealtimeListener"
    participant IO as "AppGateway (Socket.IO + Redis)"

    B->>IO: "Connect handshake auth:{token}"
    IO-->>B: "Auto-join user:B"
    B->>IO: "emit join-chat { roomId }"
    IO->>API: "assertUserCanAccessRoom(B, roomId)"
    API->>PG: "Check org membership + subgroup membership (if type=subgroup)"
    IO-->>B: "{ status: ok, roomId }"

    A->>FE: "Type & submit message (generates clientMessageId UUID)"
    FE->>API: "POST /api/v1/chats/rooms/:roomId/messages"
    API->>PG: "assertUserCanAccessRoom(A, roomId)"
    API->>PG: "TX: Insert chat_messages (UQ clientMessageId), update chat_rooms.last_message_at, upsert sender chat_read_states"
    API->>EV: "Emit chat.message_created { roomId, message, recipientUserIds }"
    API-->>FE: "201 Created { ChatMessageResponse }"

    EV->>IO: "broadcastToChatRoom(roomId, chat.message_created)"
    IO-->>B: "Receive chat.message_created in room chat:{roomId}"
    EV->>IO: "For each authorized recipient -> broadcastToUser(uid, chat.rooms_updated)"
    IO-->>B: "Sidebar updates lastMessage, timestamp, unreadCount"
```

---

## 4. Group & Subgroup Chat Rules and Persistence Guarantees

### Membership-Derived Room Access (No Separate Chat ACLs)
- **Group Chat Rooms (`type = 'group'`):** One per organization (`UQ_chat_rooms_group_org`). Every organization member has automatic access. Created automatically on `organization.created` and lazily backfilled on `GET /api/v1/chats/rooms`.
- **Subgroup Chat Rooms (`type = 'subgroup'`):** One per subgroup (`UQ_chat_rooms_subgroup`). Accessible **only** to users present in `membership_subgroups` for that `subgroup_id`. Even organization `ADMIN`s do **not** bypass subgroup chat membership in `ChatService.assertUserCanAccessRoom` (unless they belong to that subgroup), keeping subgroup conversations strictly private.
- **Immediate Revocation on Membership Removal (`RealtimeListener.handleMemberEvent`):**
  - On `member.removed`: Looks up all chat rooms in the organization, calls `server.in('user:' + userId).socketsLeave(['org:...', 'chat:...'])` to immediately evict every open Socket.IO connection for that user from those rooms, and emits `chat.access_revoked` to `user:{userId}`.
  - On `member.subgroups_updated`: Computes subgroup rooms the user no longer belongs to, calls `socketsLeave` for only those revoked `chat:{roomId}` channels, and emits `chat.access_revoked` + `chat.rooms_updated`.

### Persistence, Pagination, Idempotency & Unread Tracking
- **Persistence Before Broadcast:** Messages are persisted inside a database transaction (`ChatService.sendMessage`) *before* emitting `chat.message_created` to Socket.IO.
- **Duplicate Prevention:** Clients attach a `clientMessageId` (max 64 chars). Database partial unique index `UQ_chat_messages_client_id` on `(chat_room_id, sender_id, client_message_id)` returns the existing message cleanly on retry (`23505` conflict handled inside transaction), and `frontend/src/features/chats/hooks/useChats.ts` deduplicates messages in TanStack Query cache on both `id` and `clientMessageId`.
- **Upward Cursor Pagination:** `GET /api/v1/chats/rooms/:roomId/messages?beforeId=<uuid>&limit=50` uses keyset pagination on `(created_at DESC, id DESC)` and reverses the slice to ascending order for rendering.
- **Per-User Unread Counts (`ChatRepository.findUnreadCountsByRoomIds`):** Counts messages in accessible rooms where `sender_id <> userId` and `(created_at, id)` is strictly newer than the user's `chat_read_states.last_read_message_id` (or `last_read_at`), ensuring own messages never increment unread counts and counts survive refresh/re-login.
- **No Notification Bell Spam:** Real-time chat messages update the chat sidebar badge (`GET /api/v1/chats/unread-count`, `chat.rooms_updated`, `chat.read`) without inserting `notifications` rows per chat message.

---

## 5. Complete Server-to-Client Realtime Event Catalog

Verified against `backend/src/modules/realtime/types/realtime-events.ts` and `frontend/src/lib/socket/events.ts`. Every domain event matching `REALTIME_EVENT_PREFIXES` (`task.`, `project.`, `milestone.`, `member.`, `subgroup.`, `organization.`, `proposal.`, `comment.`, `vote.`, `ai.`, `analytics.`, `attachment.`, `invoice.`, `chat.`) is wrapped in a `RealtimeEvent` envelope:

```json
{
  "eventId": "uuid",
  "type": "chat.message_created",
  "version": 1,
  "entity": "chat",
  "entityId": "uuid",
  "data": { ... },
  "actorId": "uuid",
  "timestamp": "2026-12-11T10:00:00.000Z",
  "organizationId": "uuid"
}
```

| Category | Event Types Emitted | Target Room(s) |
| :--- | :--- | :--- |
| **Chat** | `chat.message_created` | `chat:{roomId}` |
| **Chat Sync** | `chat.rooms_updated`, `chat.read`, `chat.access_revoked` | `user:{recipientId}` |
| **Notifications** | `notification` | `user:{recipientId}` |
| **Governance** | `proposal.created`, `proposal.updated`, `proposal.stage_changed`, `proposal.voting_closed`, `proposal.implemented`, `proposal.deleted` | `proposal:{proposalId}` + (`org:{orgId}` or subgroup `user:{uid}`) *(never emitted for `draft`)* |
| **Discussions & Votes** | `comment.created`, `comment.updated`, `comment.deleted`, `comment.sentiment_updated`, `vote.cast`, `vote.changed` | `proposal:{proposalId}` (votes also notify org/subgroup listeners with anonymized `actorId: ''`) |
| **AI & Analytics** | `ai.analysis_completed`, `ai.analysis_failed`, `ai.suggestion_generated`, `analytics.report_generated` | `proposal:{proposalId}` / `org:{orgId}` |
| **Execution & Files** | `project.*`, `milestone.*`, `task.*`, `attachment.*` | `org:{orgId}` |
| **Org, Members & Billing** | `organization.*`, `subgroup.*`, `member.*`, `invoice.*` | `org:{orgId}` (+ `user:{targetUserId}` evictions) |
