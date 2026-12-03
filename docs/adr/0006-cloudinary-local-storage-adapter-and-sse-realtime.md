---
status: accepted
---

# ADR-0006: Cloudinary + Local Storage Adapter & SSE Realtime Architecture

## Decision

Sky-Lux CRM replaces earlier draft specifications for Cloudflare R2 (`@aws-sdk/client-s3`) and Socket.io WebSockets with two simpler, self-contained adapters:

1. **Cloudinary Authenticated Storage + Private Local Fallback** ([storage.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/storage.config.ts), [storage.service.ts](file:///d:/Sky-Lux-Business/backend/src/shared/storage/storage.service.ts)):
   - `StorageService` checks `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` (throwing at boot if partially configured).
   - When all three are present, uploads go to Cloudinary with `type: 'authenticated'` and HMAC/SHA-1 signed download URLs (`getSignedDownloadUrl`).
   - When unconfigured (local dev or self-hosted volume), `StorageService` writes files inside `UPLOAD_DIR` (`./uploads`, path-traversal guarded by `resolveSafeLocalPath`) and issues short-lived JWT download URLs (`/api/files/download?token=...`) signed with `derivePurposeSecret(JWT_SECRET, 'file-download')`.

2. **Server-Sent Events (SSE) + Redis Pub/Sub Realtime** ([chat.controller.ts](file:///d:/Sky-Lux-Business/backend/src/modules/chat/chat.controller.ts), [chat-pubsub.service.ts](file:///d:/Sky-Lux-Business/backend/src/modules/chat/chat-pubsub.service.ts), [notifications.controller.ts](file:///d:/Sky-Lux-Business/backend/src/modules/notifications/notifications.controller.ts)):
   - Realtime updates use HTTP REST mutations (`POST /api/conversations/:id/messages`, `read`, `typing/start`, `typing/stop`) paired with NestJS `@Sse` streams (`GET /api/conversations/stream`, `GET /api/notifications/stream`) over `Observable<MessageEvent>`.
   - Because browser `EventSource` cannot send `Authorization` headers, `/notifications/stream` (`useNotificationsRealtime.ts`) uses `withCredentials: true` (HttpOnly cookie auth), while chat SSE (`use-chat-realtime.ts`) requests a 60s `stream: true` token via `POST /api/auth/stream-token` validated by `JwtQueryAuthGuard`.
   - `ChatPubSubService` emits locally on `localEvent$` and fans out across backend replicas via Redis `psubscribe` on `skylux:chat:events:*` (falling back to local in-memory delivery if Redis is unavailable).

## Considered Options

- **Cloudflare R2 / AWS S3 SDK**: Not used in the live `StorageService`; Cloudinary handles authenticated media/document delivery without managing an S3/R2 bucket, with local disk fallback for zero-dependency development.
- **Socket.io WebSocket Gateway**: Replaced by REST + SSE because realtime chat/notifications are server-push streams while mutations already flow through validated NestJS REST controllers, avoiding sticky-session WebSocket proxy complexity behind aaPanel Nginx.

## Consequences

- Reverse proxies (aaPanel Nginx) must disable buffering (`proxy_buffering off; proxy_cache off;`) on `/api/(notifications|conversations)/stream`.
- Legacy `docs/api/API-WS-CHAT-*` design documents are historical and superseded by the SSE + REST contract.
