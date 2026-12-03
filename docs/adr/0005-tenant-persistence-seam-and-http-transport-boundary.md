---
status: accepted
---

# ADR-0005: Tenant Persistence Seam & Frontend HttpTransport Boundary

## Decision

1. **Backend Tenant Persistence Seam** ([tenant-context.ts](file:///d:/Sky-Lux-Business/backend/src/common/tenant/tenant-context.ts), [tenant-scoped.repository.ts](file:///d:/Sky-Lux-Business/backend/src/common/tenant/tenant-scoped.repository.ts)):
   - `TenantContext` holds `{ organizationId, userId, roles, isSystem }` in `AsyncLocalStorage`, populated for HTTP requests by `TenantMiddleware` and `JwtAuthGuard` (and explicitly via `TenantContext.run()` for BullMQ workers, transactions, and integration tests).
   - `TenantScopedRepository<T>` wraps TypeORM `Repository<T>` as a `Proxy`, automatically injecting `organizationId` into reads (`find`, `findOne`, `findOneBy`, `count`, `createQueryBuilder`), wrapping `orWhere` clauses in `Brackets`, assigning/validating `organizationId` on writes (`create`, `save`, `insert`, `update`, `delete`, `softDelete`, `softRemove`, `remove`), and throwing `ForbiddenException` on cross-tenant mismatches. Calls outside `TenantContext` run transparently (with `.unscoped()` / `.rawRepository` available as explicit system escape hatches).

2. **Frontend `HttpTransport` Boundary** ([http-transport.ts](file:///d:/Sky-Lux-Business/frontend/lib/http-transport.ts)):
   - Frontend services route HTTP calls through `IHttpTransport` / `HttpTransport` (`http` singleton wrapping `apiClient`) and normalize heterogeneous backend payloads (canonical `{ data, meta }`, legacy `{ items, total }`, or plain arrays) at the transport edge via `normalizePaginatedResponse<T>` into a single canonical `PaginatedResponse<T>` (`{ data: T[], meta: { page, pageSize, total, totalPages, ... } }`).

## Considered Options

- **PostgreSQL Row-Level Security (RLS) alone**: Deferred because TypeORM connection pooling + multi-tenant `SUPER_ADMIN` / BullMQ system operations require explicit context management, whereas `TenantScopedRepository` enforces invariants cleanly in application code and integration tests (`tenant-persistence-seam.integration.spec.ts`).
- **Ad-hoc pagination parsing inside React components/hooks**: Rejected because it duplicates defensive checks and leaks backend envelope variations into UI state.

## Consequences

- Services adopting `createTenantScopedRepository(repo)` gain automatic defense-in-depth against missing `organizationId` predicates even when adding new query methods.
- Frontend hooks and pages can rely on `PaginatedResponse<T>` invariants (`data` array + normalized `meta` fields, preserving extra fields like `meta.summary`).
