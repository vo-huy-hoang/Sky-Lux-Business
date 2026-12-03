---
status: accepted
---

# ADR-0004: Atomic Dossier Workflow & Pessimistic Lock Separation

## Decision

All dossier lifecycle transitions (`SUBMIT`, `START_REVIEW`, `RETURN_TO_OPERATIONS`, `REQUEST_CHANGES`, `RESUBMIT`, `APPROVE`, `COMPLETE`, `LOCK`) execute inside a single `dataSource.transaction(...)` in [DossierWorkflowService](file:///d:/Sky-Lux-Business/backend/src/modules/approvals/dossier-workflow.service.ts).

To avoid PostgreSQL error `SQLSTATE 0A000` (`FOR UPDATE is not allowed with the nullable side of an outer join`), pessimistic row locking is explicitly separated from relation joins:

1. `findDossierForUpdate` ([dossier-workflow.service.ts:428-452](file:///d:/Sky-Lux-Business/backend/src/modules/approvals/dossier-workflow.service.ts#L428-L452)) runs `SELECT ... FOR UPDATE` (`setLock('pessimistic_write')`) strictly on `dossiers` filtered by `id` and `organizationId` with **no outer joins**.
2. `DossierAccessPolicyService.assertCanViewLockedDossier` ([dossier-access-policy.service.ts:131-166](file:///d:/Sky-Lux-Business/backend/src/modules/dossiers/dossier-access-policy.service.ts#L131-L166)) checks `canViewDossier` on the locked row first, and only performs a separate `findOne` with `{ salesUser: true, operatorUser: true }` relations when `dossier.view.team` requires a `departmentId` comparison.
3. Optimistic locking via `@VersionColumn` (`version`) on `Dossier` and `Estimate` detects stale client updates (`ConflictException`) before committing state changes, `ApprovalRequest` updates, `WorkflowHistory` appends, notifications, and audit logs.

## Considered Options

- **Joining `salesUser`/`operatorUser` directly inside the `FOR UPDATE` query**: Rejected because PostgreSQL rejects `FOR UPDATE` on queries with `LEFT OUTER JOIN` (`SQLSTATE 0A000`), causing runtime crashes for `SALES`/`OPERATOR` users.
- **Optimistic locking alone without `FOR UPDATE`**: Rejected for workflow transitions because concurrent `APPROVE` / `REQUEST_CHANGES` / `SUBMIT` requests could interleave `ApprovalRequest` and `Estimate` state updates before `@VersionColumn` fails.

## Consequences

- Callers passing `relations` with `setLock('pessimistic_write')` anywhere in dossier/workflow services must keep the `FOR UPDATE` query free of nullable outer joins and use `assertCanViewLockedDossier`.
- Dashboard Redis cache keys (`dashboard:*${organizationId}*`) are invalidated after the transaction commits.
