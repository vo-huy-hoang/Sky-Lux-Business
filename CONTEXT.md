# Sky-Lux CRM — Canonical Domain Glossary (`CONTEXT.md`)

Sky-Lux CRM is a multi-tenant Travel & Tour Management ERP built as a NestJS + TypeORM modular monolith paired with a Next.js App Router frontend. This document defines the canonical ubiquitous language anchored to verified symbols and enums in the live codebase.

---

## Core Tour & Estimation Domain

**Dossier** (`Dossier` — [dossier.entity.ts](file:///d:/Sky-Lux-Business/backend/src/modules/dossiers/entities/dossier.entity.ts)):
The central commercial and operational aggregate representing a tour/service request for a `Customer` within an `Organization`. Carries `code`, `name`, `customerId`, `salesUserId`, `operatorUserId`, schedule dates (`startDate`, `endDate`, `tourDuration`), `revenueRecognitionDate`, `priority` (`PriorityLevel`: `LOW`, `MEDIUM`, `HIGH`, `URGENT`), optimistic `@VersionColumn` (`version`), `lockedAt`/`lockedBy`, and soft-delete `deletedAt`.
_Avoid_: Order, Deal, Booking, Ticket (unless referring to a flight/ticket segment).

**Dossier Lifecycle** (`DossierStatus` — [enums/index.ts](file:///d:/Sky-Lux-Business/backend/src/common/enums/index.ts#L34-L45)):
The state machine governing a `Dossier`:
- `DRAFT` → `SUBMITTED` → `IN_REVIEW` → `APPROVED` → `COMPLETED` → `LOCKED`
- Revision loop: `IN_REVIEW` → `NEED_CHANGES` → `RESUBMITTED` → `IN_REVIEW` (or `RETURN_TO_OPERATIONS` back to `SUBMITTED`)
- Additional statuses defined in `DossierStatus`: `EDITING`, `CANCELLED`

**Estimate** (`Estimate` — [estimate.entity.ts](file:///d:/Sky-Lux-Business/backend/src/modules/estimates/entities/estimate.entity.ts)):
A versioned financial quote and cost breakdown attached to a `Dossier` (`dossierId`, `versionNo`, optional `parentEstimateId`, optional `sourceImportSessionId`, optimistic `version`, `currency` defaulting to `VND`). Governed by `EstimateStatus`: `DRAFT`, `SUBMITTED`, `IN_REVIEW`, `NEED_CHANGES`, `EDITING`, `APPROVED`, `SUPERSEDED`, `REJECTED`.
_Avoid_: Quotation draft stored directly on `Dossier`.

**Revenue Line** (`EstimateRevenueLine` — [estimate-revenue-line.entity.ts](file:///d:/Sky-Lux-Business/backend/src/modules/estimates/entities/estimate-revenue-line.entity.ts)):
A billable revenue item belonging to an `Estimate`, optionally linked to a `PassengerType` and `Unit`, storing `quantity` (`NUMERIC(12,3)`), `multiplier` (`NUMERIC(12,3)`), `unitPrice` (`NUMERIC(18,2)`), `vatRate` (`NUMERIC(5,2)`), `priceBasis`, `grossAmount`, and `netAmount`.

**Cost Line** (`EstimateCostLine` — [estimate-cost-line.entity.ts](file:///d:/Sky-Lux-Business/backend/src/modules/estimates/entities/estimate-cost-line.entity.ts)):
A supplier or service expense item belonging to an `Estimate`, optionally linked to a `ServiceCategory`, `Supplier`, and `Unit`. In addition to `quantity`, `multiplier`, `unitPrice`, `vatRate`, `grossAmount`, and `netAmount`, it tracks `sourceAmount` (preserved Excel subtotal), `categoryTitle`, and `validationStatus`. On the frontend ([estimate-valuation.ts](file:///d:/Sky-Lux-Business/frontend/lib/estimate-valuation.ts#L357-L423)), VAT cost lines are classified into 5 standard sections (`1.1 VÉ THAM QUAN`, `1.2 KHÁCH SẠN`, `1.2b ĂN UỐNG`, `1.3 VẬN CHUYỂN`, `1.4 CÁC DỊCH VỤ KHÁC`) separately from zero-VAT lines.

---

## Financial Valuation

**Workbook Gross vs. Valued Net** (`EXCEL_VAT_DIVISOR = 1.08` — [estimate-valuation.util.ts](file:///d:/Sky-Lux-Business/backend/src/common/utils/estimate-valuation.util.ts), [estimate-valuation.ts](file:///d:/Sky-Lux-Business/frontend/lib/estimate-valuation.ts)):
The canonical Sky-Lux 8% VAT valuation model shared 1:1 between backend and frontend (`valuateEstimate`, `calculateWorkbookGrossAmount`, `calculateValuedNetAmount`):
- **Workbook Gross**: `quantity * multiplier * unitPrice` (or `sourceAmount` on the frontend when `unitPrice` is absent/zero).
- **Revenue Valued Net**: `revenueGross / 1.08` (all revenue is normalized by the 8% VAT summary divisor).
- **Cost Valued Net**: `vatRate > 0 ? gross / 1.08 : gross` (`costVatNet + costNoVatNet`).
- **Gross Profit & Margin**: `profitExact = revenueNet - costNet`, `profit = Math.round(profitExact)`, and `marginPercent = revenueNet > 0 ? Number(((profitExact / revenueNet) * 100).toFixed(2)) : 0`.

**Estimate Reconciliation** (`reconcileEstimateValuation`, `ReconciliationStatus`):
Compares computed workbook line totals against an imported workbook's declared summary cells (`totalRevenue`, `totalCost`, `totalProfit`), returning `'MATCHED'`, `'ROUNDING_TOLERANCE'` (delta `> 1` and `<= 1000` VND), or `'MISMATCH'` (delta `> 1000` VND or `hasLineTampering`).

---

## Multi-Tenancy & Persistence

**Tenant / Organization** (`Organization`, `OrganizationSetting` — [organization.entity.ts](file:///d:/Sky-Lux-Business/backend/src/modules/organizations/entities/organization.entity.ts)):
The root multi-tenant boundary (`organizationId` UUID) owning departments, users, roles, customers, suppliers, dossiers, estimates, and operational records. Active tenant uniqueness constraints use partial unique indexes (`WHERE deleted_at IS NULL`, e.g. `idx_organizations_code_partial`, `idx_organizations_slug_partial`).

**Tenant Persistence Seam** (`TenantContext`, `TenantMiddleware`, `TenantScopedRepository` — [tenant-context.ts](file:///d:/Sky-Lux-Business/backend/src/common/tenant/tenant-context.ts), [tenant-scoped.repository.ts](file:///d:/Sky-Lux-Business/backend/src/common/tenant/tenant-scoped.repository.ts)):
- `TenantContext` stores `{ organizationId, userId, roles, isSystem }` in Node `AsyncLocalStorage` per HTTP request (via `TenantMiddleware` + `JwtAuthGuard`) or background/test execution (`TenantContext.run(...)`).
- `TenantScopedRepository<T>` wraps TypeORM `Repository<T>` as a Proxy, injecting `organizationId = TenantContext.getOrganizationId()` into reads, writes, and `QueryBuilder` clauses (including wrapped `orWhere` `Brackets`), throwing `ForbiddenException` on cross-tenant mismatches, and exposing `.unscoped()` / `.rawRepository` for explicit system operations.

---

## Customer Ownership & Visibility Scope

**Customer** (`Customer`, `CustomerType` — [enums/index.ts](file:///d:/Sky-Lux-Business/backend/src/common/enums/index.ts#L15-L19)):
A client entity (`INDIVIDUAL`, `COMPANY`, `ORGANIZATION`) scoped to `organizationId`, with optional `assignedSalesId` ownership. Distinct from `CustomerContact` (company contacts) and `DossierPassenger` (travelers on a dossier).
_Avoid_: Account, Buyer, Passenger (when referring to the contracting customer).

**Customer Visibility Scope** (`CustomerAccessPolicyService`, `CustomerVisibilityScope` — [customer-access-policy.service.ts](file:///d:/Sky-Lux-Business/backend/src/modules/customers/customer-access-policy.service.ts)):
- `'ALL'`: Granted to `SUPER_ADMIN`, `CEO_ADMIN`, `DIRECTOR`, `ADMIN`, `OPERATOR`, or permissions `*`, `customer.manage.all`, `customer.view.all`.
- `'OWN'`: Scoped to `SALES` (or `customer.manage` / `customer.view`). A caller sees a customer only if `customer.assignedSalesId === user.id` OR there exists a non-deleted dossier (`d.deleted_at IS NULL`) in the same organization linking `d.customer_id = customer.id` with `(d.sales_user_id = user.id OR d.created_by = user.id)`.
- **Anti-Enumeration**: `assertCanAccessCustomer` throws `404 NotFoundException` when a customer is in another organization or outside `OWN` scope.
- **Scoped Summary (`meta.summary`)**: `CustomersService.findAll` returns `PaginatedCustomersResult` whose `meta.summary` (`{ total, active, business, individual }`) is computed through the same `CustomerAccessPolicyService.applyVisibilityScope` filter as the paginated list.

---

## Approval Workflow & Concurrency

**Approval Workflow** (`DossierWorkflowService`, `ApprovalRequest`, `WorkflowHistory`, `DossierChangeRequest` — [dossier-workflow.service.ts](file:///d:/Sky-Lux-Business/backend/src/modules/approvals/dossier-workflow.service.ts)):
Executes dossier and estimate state transitions (`SUBMIT`, `START_REVIEW`, `RETURN_TO_OPERATIONS`, `REQUEST_CHANGES`, `RESUBMIT`, `APPROVE`, `COMPLETE`, `LOCK`) inside a single `dataSource.transaction(...)`. Records `ApprovalRequest` steps (`OPERATOR_REVIEW`, `EXECUTIVE_APPROVAL`), immutable `WorkflowHistory` entries, and `DossierChangeRequest` threads (`OPEN` → `RESPONDED`).

**Pessimistic Lock Separation** (`findDossierForUpdate`, `assertCanViewLockedDossier` — [dossier-workflow.service.ts:428-452](file:///d:/Sky-Lux-Business/backend/src/modules/approvals/dossier-workflow.service.ts#L428-L452), [dossier-access-policy.service.ts:131-166](file:///d:/Sky-Lux-Business/backend/src/modules/dossiers/dossier-access-policy.service.ts#L131-L166)):
`findDossierForUpdate` issues `SELECT ... FOR UPDATE` (`setLock('pessimistic_write')`) strictly on `dossiers` without outer joins (preventing PostgreSQL `SQLSTATE 0A000: FOR UPDATE is not allowed with the nullable side of an outer join`). `assertCanViewLockedDossier` then hydrates `salesUser`/`operatorUser` in a separate `findOne` only if the caller relies on `dossier.view.team` department visibility.

---

## Schedule Date Extraction & Calendar Projection

**Schedule Date Extraction** (`schedule-date-extractor.ts` — [schedule-date-extractor.ts](file:///d:/Sky-Lux-Business/backend/src/modules/imports/schedule-date-extractor.ts)):
Deterministic, timezone-safe `YYYY-MM-DD` date parser (`normalizeCalendarDate`, `extractScheduleRangeFromText`, `deriveEndDateFromDuration`, `extractScheduleDatesFromWorkbookSheet`, `extractDatesFromStagingRecord`). Resolves workbook schedules using priority sources (`ScheduleDateExtractionSource`): `LABELED_RANGE`, `LABELED_SEPARATE_CELLS`, `CELL_SCAN_RANGE`, `SINGLE_DAY`, `DURATION_INFERRED`, `LEGACY_CELL`, or `NONE` (emitting `MISSING_SCHEDULE_DATE` warning), while explicitly skipping birth-date labels (`NGÀY SINH`, `DOB`).

**Schedule Editing & Calendar Projection** (`DossierScheduleInlineEditor`, `calendar-projection.ts` — [DossierScheduleInlineEditor.tsx](file:///d:/Sky-Lux-Business/frontend/components/dossiers/detail/components/DossierScheduleInlineEditor.tsx), [calendar-projection.ts](file:///d:/Sky-Lux-Business/frontend/app/\(main\)/tasks/components/calendar/calendar-projection.ts)):
- `DossierScheduleInlineEditor` provides inline `DatePicker.RangePicker` schedule editing on dossier details, enforcing `canEditDossierSchedule` and blocking edits when `dossier.status === 'LOCKED'`.
- `calendar-projection.ts` converts dossier `[startDate, endDate]` spans into Monday-first Month lane spans (`projectCalendarSchedule`), 7-day Week columns (`projectWeekSchedule`), Day lists (`projectDaySchedule`), exact visible query windows (`getCalendarVisibleRange`), and `COMPLETED` vs `LOCKED` semantic badges (`getScheduleStatusMeta`).

---

## Roles, Capabilities & Deletion Policy

**System Roles**:
- `SUPER_ADMIN`: Platform-wide operator; sole role permitted by `OrganizationsController` (`assertSuperAdmin`) and `isPlatformSuperAdmin` to list/create `Organization` tenants.
- `CEO_ADMIN`: Organization-scoped executive administrator; bypasses standard permission checks within its tenant via `RolesGuard` / `PermissionsGuard` (`app.adminRoles`) and `isExecutiveAdmin`.
- `OPERATOR`: Operations specialist reviewing costings, suppliers, tasks, and dossiers (`START_REVIEW`, `REQUEST_CHANGES`, `APPROVE` when permitted).
- `SALES`: Commercial specialist creating/importing customers and dossiers (`SUBMIT`, `RESUBMIT`, `respondToChangeRequest`), scoped by `OWN` / `TEAM` policies.
- `ACCOUNTANT`: Financial specialist (`dossier.view.all`, `estimate.view`, `finance.view`, `finance.manage`, `report.view`, `report.export`).

**Capability & Permission Resolution** (`hasPermission`, `authorization-policy.ts`, `DossierAccessPolicyService` — [permission.util.ts](file:///d:/Sky-Lux-Business/backend/src/common/utils/permission.util.ts), [authorization-policy.ts](file:///d:/Sky-Lux-Business/frontend/lib/authorization-policy.ts)):
- **`.manage` → `.view` Parity**: Both backend and frontend `hasPermission` grant `<module>.view` automatically when the caller holds `<module>.manage` or `*`.
- **Dossier Visibility Scopes**: `dossier.view.all` (tenant-wide), `dossier.view.team` (matching `salesUser.departmentId` or `operatorUser.departmentId`), and `dossier.view.own` (`salesUserId`, `operatorUserId`, or `createdBy === user.id`).
- **Customer Capabilities**: `customer.view`, `customer.view.all`, `customer.manage`, `customer.manage.all`.
- **`LOCKED` / High-Risk Delete Policy** (`DossierAccessPolicyService.assertCanDelete`, `DossiersService.remove` — [dossier-access-policy.service.ts:206-253](file:///d:/Sky-Lux-Business/backend/src/modules/dossiers/dossier-access-policy.service.ts#L206-L253), [dossiers.service.ts:759-793](file:///d:/Sky-Lux-Business/backend/src/modules/dossiers/dossiers.service.ts#L759-L793)):
  Soft-deleting dossiers in `LOCKED`, `APPROVED`, or `COMPLETED` status is restricted to `isAdmin(user)` (`SUPER_ADMIN`, `CEO_ADMIN`, `DIRECTOR`, `ADMIN`, `*`, or `dossier.manage.all`), throwing `400 BadRequestException` for non-admin callers. Even for admins, `DossiersService.remove` rejects deletion (`409 ConflictException`) if active real `Payment` records exist on the dossier, and permanent `purge` is restricted strictly to `isAdmin(user)`.
