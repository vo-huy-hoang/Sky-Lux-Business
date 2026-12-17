import { MigrationInterface, QueryRunner } from 'typeorm';

export class TargetBoundKpiResultsAndScopeFilters1797100000000 implements MigrationInterface {
  name = 'TargetBoundKpiResultsAndScopeFilters1797100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "kpi_metric_definitions"
      ADD COLUMN IF NOT EXISTS "scope_filters" JSONB;
    `);

    await queryRunner.query(`
      ALTER TABLE "kpi_targets"
      ADD COLUMN IF NOT EXISTS "scope_filters" JSONB;
    `);

    await queryRunner.query(`
      ALTER TABLE "kpi_targets"
      ADD COLUMN IF NOT EXISTS "scope_key" VARCHAR(64) NOT NULL DEFAULT '';
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "idx_kpi_targets_unique_source_partial";
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_kpi_targets_unique_source_partial"
      ON "kpi_targets" (
        "organization_id",
        "user_id",
        "metric_code",
        "period_type",
        "period_start",
        "period_end",
        "source",
        "scope_key"
      )
      WHERE deleted_at IS NULL;
    `);

    await queryRunner.query(`
      ALTER TABLE "kpi_results"
      ADD COLUMN IF NOT EXISTS "target_id" UUID REFERENCES "kpi_targets"("id") ON DELETE CASCADE;
    `);

    await queryRunner.query(`
      UPDATE "kpi_results" r
      SET "target_id" = matched.target_id
      FROM (
        SELECT DISTINCT ON (r2.id)
          r2.id AS result_id,
          t.id AS target_id
        FROM "kpi_results" r2
        INNER JOIN "kpi_targets" t
          ON t.organization_id = r2.organization_id
         AND t.user_id = r2.user_id
         AND t.metric_code = r2.metric_code
         AND t.period_type::text = r2.period_type::text
         AND t.period_start = r2.period_start
         AND t.period_end = r2.period_end
         AND t.deleted_at IS NULL
        WHERE r2.target_id IS NULL
          AND r2.deleted_at IS NULL
        ORDER BY
          r2.id,
          CASE WHEN t.source::text = 'COMPANY_ASSIGNED' THEN 0 ELSE 1 END,
          t.created_at ASC
      ) AS matched
      WHERE r.id = matched.result_id
        AND r.target_id IS NULL;
    `);

    await queryRunner.query(`
      WITH ranked_target_results AS (
        SELECT
          id,
          ROW_NUMBER() OVER (
            PARTITION BY "target_id"
            ORDER BY is_locked DESC, updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
          ) AS row_num
        FROM "kpi_results"
        WHERE deleted_at IS NULL
          AND "target_id" IS NOT NULL
      )
      UPDATE "kpi_results"
      SET deleted_at = CURRENT_TIMESTAMP
      WHERE id IN (
        SELECT id FROM ranked_target_results WHERE row_num > 1
      );
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "idx_kpi_results_unique_period_partial";
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_kpi_results_unique_target_partial"
      ON "kpi_results" ("target_id")
      WHERE deleted_at IS NULL AND "target_id" IS NOT NULL;
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_kpi_results_legacy_period_partial"
      ON "kpi_results" ("organization_id", "user_id", "metric_code", "period_type", "period_start", "period_end")
      WHERE deleted_at IS NULL AND "target_id" IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "idx_kpi_results_legacy_period_partial";
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "idx_kpi_results_unique_target_partial";
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_kpi_results_unique_period_partial"
      ON "kpi_results" ("organization_id", "user_id", "metric_code", "period_type", "period_start", "period_end")
      WHERE deleted_at IS NULL;
    `);
    await queryRunner.query(`
      ALTER TABLE "kpi_results" DROP COLUMN IF EXISTS "target_id";
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "idx_kpi_targets_unique_source_partial";
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_kpi_targets_unique_source_partial"
      ON "kpi_targets" ("organization_id", "user_id", "metric_code", "period_type", "period_start", "period_end", "source")
      WHERE deleted_at IS NULL;
    `);
    await queryRunner.query(`
      ALTER TABLE "kpi_targets" DROP COLUMN IF EXISTS "scope_key";
    `);
    await queryRunner.query(`
      ALTER TABLE "kpi_targets" DROP COLUMN IF EXISTS "scope_filters";
    `);
    await queryRunner.query(`
      ALTER TABLE "kpi_metric_definitions" DROP COLUMN IF EXISTS "scope_filters";
    `);
  }
}
