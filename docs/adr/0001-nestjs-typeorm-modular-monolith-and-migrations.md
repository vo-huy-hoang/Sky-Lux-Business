---
status: accepted
---

# ADR-0001: NestJS + TypeORM Modular Monolith & Migration Discipline

## Decision

Sky-Lux CRM backend is built as a **NestJS 11 + TypeORM 1.1 Modular Monolith** backed by PostgreSQL 16 and Redis 7, with `synchronize: false` enforced across both runtime ([database.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/database.config.ts)) and CLI ([data-source.ts](file:///d:/Sky-Lux-Business/backend/src/database/data-source.ts)). Schema and data evolution happen exclusively through ordered TypeORM migrations, including idempotent data backfills ([1795000000000-BackfillCustomerAssignedSalesFromDossiers.ts](file:///d:/Sky-Lux-Business/backend/src/database/migrations/1795000000000-BackfillCustomerAssignedSalesFromDossiers.ts)) and soft-delete-aware partial unique indexes ([1796000000000-PartialUniqueIndexesAndTenantKeys.ts](file:///d:/Sky-Lux-Business/backend/src/database/migrations/1796000000000-PartialUniqueIndexesAndTenantKeys.ts)).

In addition, [setup-numeric-parser.ts](file:///d:/Sky-Lux-Business/backend/src/database/setup-numeric-parser.ts) is imported at process startup ([main.ts](file:///d:/Sky-Lux-Business/backend/src/main.ts#L6), [data-source.ts](file:///d:/Sky-Lux-Business/backend/src/database/data-source.ts#L1), and [database.config.ts](file:///d:/Sky-Lux-Business/backend/src/config/database.config.ts#L1)) to register a `pg` type parser for PostgreSQL OID `1700` (`NUMERIC`), ensuring `NUMERIC(18,2)` and `NUMERIC(12,3)` columns deserialize consistently as finite JavaScript numbers rather than strings.

## Considered Options

- **Microservices**: Rejected for Phase 1–2 because transactional consistency across dossiers, estimates, approvals, and audit logs is significantly simpler and safer in a single ACID PostgreSQL transaction boundary.
- **TypeORM `synchronize: true`**: Rejected because automatic schema diffing risks destructive drops in multi-tenant production databases and cannot express partial unique indexes (`WHERE deleted_at IS NULL`) or deterministic data backfills like `1795000000000`.

## Consequences

- Soft-deleted records (`users`, `organizations`, `roles`, `permissions`, `units`, `customers`, `suppliers`, `departments`) no longer block re-creation of identical codes or emails thanks to `1796000000000` partial unique indexes (`WHERE deleted_at IS NULL`).
- Legacy customers without `assigned_sales_id` are deterministically backfilled by `1795000000000` from the earliest non-deleted dossier's `COALESCE(sales_user_id, created_by)` within the same organization.
- Every new schema or index change must ship as a reviewed migration tested against `migration:run` / `migration:revert`.
