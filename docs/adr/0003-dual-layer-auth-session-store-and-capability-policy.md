---
status: accepted
---

# ADR-0003: Dual-Layer Auth Session Store & Capability Authorization Policy

## Decision

Authentication and authorization combine a **dual-layer Redis + PostgreSQL session store**, **purpose-derived JWT secrets**, **pure frontend capability policies**, and **centralized domain access policies**:

1. **Dual-Layer `AuthSessionStore`** ([auth-session.store.ts](file:///d:/Sky-Lux-Business/backend/src/modules/auth/auth-session.store.ts)): `JwtAuthGuard` and `JwtQueryAuthGuard` read `user:auth-meta:${userId}` (`status`, `authVersion`, `organizationId`, `mustChangePassword`) from Redis (300s TTL) with automatic PostgreSQL fallback if Redis misses or errors. Password changes, role updates, user locks, and `revokeSessions` increment `users.auth_version` in PostgreSQL and evict the Redis key for immediate token revocation.
2. **Purpose-Derived JWT Secrets** (`derivePurposeSecret`): Distinct signing secrets are derived for `'access'`, `'stream'` (60s SSE tokens), and `'file-download'` (local storage download tokens), preventing cross-use of tokens across boundaries.
3. **Pure Frontend Capability & Route Policy** ([authorization-policy.ts](file:///d:/Sky-Lux-Business/frontend/lib/authorization-policy.ts)): Route visibility, capability predicates (`isPlatformSuperAdmin`, `isExecutiveAdmin`, `canApproveDossier`, `canDeleteHighRiskDossier`, etc.), and `.manage` → `.view` parity (`hasPermission`) live in a pure, React-free TypeScript module tested in-process.
4. **Centralized Domain Access Policies**:
   - [DossierAccessPolicyService](file:///d:/Sky-Lux-Business/backend/src/modules/dossiers/dossier-access-policy.service.ts) enforces `dossier.view.all` / `dossier.view.team` / `dossier.view.own`, mutation rules, and `LOCKED`/`APPROVED`/`COMPLETED` delete restrictions (`isAdmin` only).
   - [CustomerAccessPolicyService](file:///d:/Sky-Lux-Business/backend/src/modules/customers/customer-access-policy.service.ts) scopes `SALES` (`OWN`) to customers where `assignedSalesId === user.id` OR an active non-deleted dossier links the customer to `(sales_user_id = user.id OR created_by = user.id)`.
   - Both policy services throw `404 NotFoundException` on cross-tenant or out-of-scope ID lookups (anti-enumeration).

## Considered Options

- **Stateless JWT-only validation**: Rejected because locked accounts or demoted roles would remain valid until token expiry.
- **Database query on every API request**: Rejected to avoid read load on `users` for every authenticated call while still keeping DB as the authoritative fallback when Redis is unavailable.

## Consequences

- `frontend/middleware.ts` delegates internal route auth checks to the client auth boundary (because sessions also persist in `localStorage`, which Edge middleware cannot inspect), while backend NestJS guards enforce all data access.
- `RolesGuard` / `PermissionsGuard` treat `app.adminRoles` (`SUPER_ADMIN`, `CEO_ADMIN`) as organization-level admin bypasses; platform-only actions (`OrganizationsController`) must explicitly enforce `assertSuperAdmin()`.
