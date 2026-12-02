import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 1795000000000: Backfill Customer Assigned Sales From Dossiers
 *
 * Idempotently populates `customers.assigned_sales_id` where it is currently NULL
 * on non-deleted customers by resolving the earliest linked non-deleted dossier's
 * `COALESCE(d.sales_user_id, d.created_by)` belonging to an active user in the
 * same organization.
 */
export class BackfillCustomerAssignedSalesFromDossiers1795000000000
  implements MigrationInterface
{
  name = 'BackfillCustomerAssignedSalesFromDossiers1795000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "customers" c
      SET
        "assigned_sales_id" = resolved."owner_user_id",
        "updated_at" = CURRENT_TIMESTAMP
      FROM (
        SELECT DISTINCT ON (d."customer_id")
          d."customer_id",
          u."id" AS "owner_user_id"
        FROM "dossiers" d
        INNER JOIN "customers" target_c
          ON target_c."id" = d."customer_id"
         AND target_c."organization_id" = d."organization_id"
         AND target_c."assigned_sales_id" IS NULL
         AND target_c."deleted_at" IS NULL
        INNER JOIN "users" u
          ON u."id" = COALESCE(d."sales_user_id", d."created_by")
         AND u."organization_id" = target_c."organization_id"
         AND u."deleted_at" IS NULL
        WHERE d."deleted_at" IS NULL
          AND COALESCE(d."sales_user_id", d."created_by") IS NOT NULL
        ORDER BY d."customer_id", d."created_at" ASC, d."id" ASC
      ) resolved
      WHERE c."id" = resolved."customer_id"
        AND c."assigned_sales_id" IS NULL
        AND c."deleted_at" IS NULL;
    `);
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Non-destructive data backfill: rolling back should not strip valid sales ownership.
  }
}
