# Sky-Lux CRM - Verification & Test Coverage Map

This document maps documented system rules and security boundaries against empirical verification evidence across unit, integration, and e2e test suites.

---

## 1. Existing Coverage (Empirically Verified Today)

Every row below is backed by passing tests in the repository today:
- **Backend**: 95 passed (2 skipped) of 97 test suites; 999 passing tests (15 skipped) ([backend/package.json](file:///d:/Sky-Lux-Business/backend/package.json))
- **Frontend**: 104 passed of 104 test suites; 692 passing tests ([frontend/package.json](file:///d:/Sky-Lux-Business/frontend/package.json))
- **Grand Total**: 199 active passing test suites (2 skipped), 1,691 passing automated tests.

| Domain & Use-Case | Rule Enforced | Expected Behavior (Positive & Deny) | Evidence Source (Code & Test Suite) | Status | CI Gate |
| :--- | :--- | :--- | :--- | :---: | :---: |
| **Theme: Design Tokens** | Single source of truth tokens must provide valid 6-digit hex and meet WCAG AA contrast standards | All required tokens present, valid hex regex, contrast ratio >= 4.5:1 | [theme-tokens.test.ts](file:///d:/Sky-Lux-Business/frontend/__tests__/theme-tokens.test.ts) | Existing | Yes |
| **Performance: Dynamic Code-Splitting** | `xlsx` and `chart.js` dynamically loaded on demand, not in initial page bundle | Clicking export triggers dynamic import; charts render with skeleton fallback | [excel-export-and-dynamic-charts.test.ts](file:///d:/Sky-Lux-Business/frontend/__tests__/excel-export-and-dynamic-charts.test.ts) | Existing | Yes |
| **UI: Decomposed Dashboard Widgets** | Dashboard widgets isolated as deep modules with clean props interfaces | All sub-widgets render independently with drill-down routes & accessible headings | [decomposed-dashboard-widgets.test.tsx](file:///d:/Sky-Lux-Business/frontend/__tests__/decomposed-dashboard-widgets.test.tsx) | Existing | Yes |
| **Routing: Canonical Navigation** | Canonical routes (`/dashboard`, `/dossiers`, `/tasks`) without `/main/` prefix; 308 redirects for legacy bookmarks | Direct navigation works; `/main/:path*` redirects with 308 | [routes.config.test.ts](file:///d:/Sky-Lux-Business/frontend/__tests__/routes.config.test.ts) | Existing | Yes |
| **Auth: Concurrency & Rollback** | Concurrent login requests must generate valid sessions without race conditions; DB failures roll back | Multiple concurrent login requests succeed; transaction rollback cleans state | [auth-concurrency-and-rollback.integration.spec.ts](file:///d:/Sky-Lux-Business/backend/src/modules/auth/auth-concurrency-and-rollback.integration.spec.ts) | Existing | Yes |
| **Auth: Token Verification** | Reject invalid signatures, expired tokens, or inactive users | Valid -> 200; Inactive/malformed -> 401 Unauthorized | [jwt-auth.guard.spec.ts](file:///d:/Sky-Lux-Business/backend/src/common/guards/jwt-auth.guard.spec.ts) | Existing | Yes |
| **Auth: Redis Auth Cache** | Sub-millisecond verification via `user:auth-meta:${id}`; graceful fallback to DB on Redis timeout | Cache hit -> skip DB; Redis down -> query DB & warn, no 500 error | [jwt-auth.guard.spec.ts](file:///d:/Sky-Lux-Business/backend/src/common/guards/jwt-auth.guard.spec.ts) | Existing | Yes |
| **Auth: Realtime Stream Tokens** | SSE endpoints require `stream: true` claim; regular JWT rejected | Token with `stream: true` -> 200; standard JWT -> 401 Unauthorized | [jwt-query-auth.guard.spec.ts](file:///d:/Sky-Lux-Business/backend/src/common/guards/jwt-query-auth.guard.spec.ts) | Existing | Yes |
| **Org: Atomic Onboarding** | Creating organization, settings, departments, roles, and CEO must be in single transaction | All succeed or entire transaction rolls back; no orphan records | [organizations.service.spec.ts](file:///d:/Sky-Lux-Business/backend/src/modules/organizations/organizations.service.spec.ts) | Existing | Yes |
| **Org: Super Admin Guard** | Only `SUPER_ADMIN` can list all tenants or create organizations | `SUPER_ADMIN` -> 200; `CEO_ADMIN` or other -> 403 Forbidden | [organizations.controller.spec.ts](file:///d:/Sky-Lux-Business/backend/src/modules/organizations/organizations.controller.spec.ts) | Existing | Yes |
| **Dossier: State Machine** | Transitions follow strict lifecycle (`DRAFT` -> `SUBMITTED` -> `IN_REVIEW` -> `APPROVED` -> `LOCKED`) | Valid step -> updates state; invalid transition -> 400 BadRequest | [dossier-workflow.service.spec.ts](file:///d:/Sky-Lux-Business/backend/src/modules/approvals/dossier-workflow.service.spec.ts) | Existing | Yes |
| **Dossier: Tenant Isolation** | Queries must strictly isolate dossiers by `organizationId` | Scoped to caller tenant; cross-tenant UUID -> 404 NotFound | [dossiers.integration.spec.ts](file:///d:/Sky-Lux-Business/backend/src/modules/dossiers/dossiers.integration.spec.ts) | Existing | Yes |
| **Dossier: Row Visibility** | `dossier.view.own` sees only assigned; `dossier.view.team` sees department | Out of scope dossier -> empty list or 404 | [dossiers.service.spec.ts](file:///d:/Sky-Lux-Business/backend/src/modules/dossiers/dossiers.service.spec.ts) | Existing | Yes |
| **Estimates: Calculations** | Revenue & cost lines must calculate gross profit & margin accurately | `profit = totalRevenue - totalCost`; `margin = profit / revenue` | [estimates.service.spec.ts](file:///d:/Sky-Lux-Business/backend/src/modules/estimates/estimates.service.spec.ts) | Existing | Yes |
| **Estimates: Freeze on Approval**| Approved estimates cannot have revenue/cost lines mutated | Editing approved estimate -> 400 BadRequest | [estimates.integration.spec.ts](file:///d:/Sky-Lux-Business/backend/src/modules/estimates/estimates.integration.spec.ts) | Existing | Yes |
| **Import: Formula Injection** | Cells starting with `=`, `+`, `-`, `@` must be sanitized with `'` prefix | Malicious cell values sanitized in staging rows | [import.processor.spec.ts](file:///d:/Sky-Lux-Business/backend/src/modules/imports/queue/import.processor.spec.ts) | Existing | Yes |
| **Import: Workbook Parsing** | Customer budget excel structure parsed into customer, dossier, and estimate items | Valid structure -> staged; invalid headers -> 400 with errors | [customer-budget.parser.spec.ts](file:///d:/Sky-Lux-Business/backend/src/modules/imports/customer-budget.parser.spec.ts) | Existing | Yes |
| **Rate Limiter: Redis Storage** | Requests exceeding throttler limits rejected with 429 | Exceeded limit -> 429 Too Many Requests | [throttler.spec.ts](file:///d:/Sky-Lux-Business/backend/src/common/throttler/throttler.spec.ts) | Existing | Yes |
| **RBAC: Permission Evaluation** | Wildcard `*` and hierarchical permissions evaluated correctly | Matching code -> allow; missing code -> 403 Forbidden | [permission.util.spec.ts](file:///d:/Sky-Lux-Business/backend/src/common/utils/permission.util.spec.ts) | Existing | Yes |

---

## 2. Proposed Tests (Recommended Prior to Production Launch)

The following tests are designed to cover edge conditions and boundary crossings:

| Use-Case | Target Rule | Test Type | Expected Behavior | Proposed Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **Multi-Tenancy Cross-Org Mutation** | Preventing tenant ID tampering in nested entity creation (e.g. creating customer contact with mismatched org ID) | Automated Integration | Mutation blocked with `400` or `404`; contact never assigned to foreign tenant | E2E test executing `POST /api/customers/:id/contacts` with spoofed foreign IDs |
| **Environment Boot Fail-Fast** | Server boot must abort immediately if `JWT_SECRET` or `DB_PASSWORD` is empty | Automated Unit | NestJS bootstrap throws error during `ConfigModule` initialization | Test bootstrapping app with `process.env.JWT_SECRET = ''` |
| **Excel Staging Overload** | Enforcing 30MB file size limits and 10,000-row batch boundary in `ImportProcessor` | Guarded Live | Rejects oversized files before reading entire workbook into heap | Upload synthetic 50,000-row workbook and assert worker memory ceiling |
| **SSE Client Keep-Alive Teardown** | Abrupt SSE client disconnect must cleanly unregister Redis Pub/Sub subscription | Automated Integration | Redis subscriber count drops to zero after connection drop | Simulate client TCP reset during message streaming |
| **Frontend Middleware Canonical Redirects** | Canonical redirects (`/client` -> `/`, `/auth/login` -> `/login`, `/main/*` -> `/:path*`) while keeping `/` and `/login` reachable | Automated Unit | Redirects emit canonical URLs; internal routes pass through to client auth boundary | Jest test running `NextRequest` through `middleware.ts` |

---

## 3. Gaps (Documented Rules Lacking Automated CI Verification)

Ranked strictly by what crossing the gap exposes to the platform:

### 1. Environment Variable Schema Validation (Implemented)
- **Documented Rule**: [docs/architecture/README.md](file:///d:/Sky-Lux-Business/docs/architecture/README.md) requires fail-fast validation on missing environment variables.
- **Current State**: Implemented in [backend/src/config/env.validations.ts](file:///d:/Sky-Lux-Business/backend/src/config/env.validations.ts), wired into `ConfigModule.forRoot({ validate })`, and tested by [env.validations.spec.ts](file:///d:/Sky-Lux-Business/backend/src/config/env.validations.spec.ts). (Follow-up cleanup: remove optional legacy `R2_*` properties from `EnvironmentVariables`.)

### 2. Crawler Defense via `robots.txt` (Implemented)
- **Documented Rule**: [docs/architecture/README.md](file:///d:/Sky-Lux-Business/docs/architecture/README.md) defines Sky-Lux as an internal enterprise ERP with zero public indexable surfaces.
- **Current State**: [frontend/public/robots.txt](file:///d:/Sky-Lux-Business/frontend/public/robots.txt) is present with `Disallow: /`, paired with `robots` metadata in [layout.tsx](file:///d:/Sky-Lux-Business/frontend/app/layout.tsx).

### 3. Legacy WebSocket Spec vs. Live SSE Protocol (Low)
- **Documented Rule**: Historical API spec files `docs/api/API-WS-CHAT-001` through `008` describe `ws://` WebSocket frames.
- **Current State**: The live platform uses SSE (`@Sse`) + HTTP REST + Redis Pub/Sub (`ChatPubSubService`), covered by [chat.controller.spec.ts](file:///d:/Sky-Lux-Business/backend/src/modules/chat/chat.controller.spec.ts) and [chat-pubsub.service.spec.ts](file:///d:/Sky-Lux-Business/backend/src/modules/chat/chat-pubsub.service.spec.ts).
