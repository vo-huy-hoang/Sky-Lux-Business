import { MigrationInterface, QueryRunner } from 'typeorm';

export class DynamicKpiMetricCatalog1797000000000 implements MigrationInterface {
  name = 'DynamicKpiMetricCatalog1797000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "kpi_targets"
      ALTER COLUMN "metric_code" TYPE varchar(64) USING "metric_code"::text;
    `);

    await queryRunner.query(`
      ALTER TABLE "kpi_results"
      ALTER COLUMN "metric_code" TYPE varchar(64) USING "metric_code"::text;
    `);

    await queryRunner.query(`
      DROP TYPE IF EXISTS "public"."kpi_targets_metric_code_enum";
    `);

    await queryRunner.query(`
      DROP TYPE IF EXISTS "public"."kpi_results_metric_code_enum";
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_kpi_targets_unique_source_partial"
      ON "kpi_targets" ("organization_id", "user_id", "metric_code", "period_type", "period_start", "period_end", "source")
      WHERE deleted_at IS NULL;
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_kpi_results_unique_period_partial"
      ON "kpi_results" ("organization_id", "user_id", "metric_code", "period_type", "period_start", "period_end")
      WHERE deleted_at IS NULL;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "kpi_metric_definitions" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "organization_id" UUID NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
        "code" VARCHAR(64) NOT NULL,
        "name" VARCHAR(120) NOT NULL,
        "description" VARCHAR(255),
        "category" VARCHAR(32) NOT NULL DEFAULT 'ACTIVITY',
        "unit_label" VARCHAR(40) NOT NULL DEFAULT 'lần',
        "value_format" VARCHAR(32) NOT NULL DEFAULT 'COUNT',
        "calculation_mode" VARCHAR(32) NOT NULL DEFAULT 'MANUAL',
        "system_formula_key" VARCHAR(64),
        "is_system" BOOLEAN NOT NULL DEFAULT false,
        "is_active" BOOLEAN NOT NULL DEFAULT true,
        "sort_order" INT NOT NULL DEFAULT 100,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "deleted_at" TIMESTAMPTZ
      );
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_kpi_metric_definitions_org_code_partial"
      ON "kpi_metric_definitions" ("organization_id", "code")
      WHERE deleted_at IS NULL;
    `);

    await queryRunner.query(`
      INSERT INTO "kpi_metric_definitions" (
        "organization_id",
        "code",
        "name",
        "category",
        "unit_label",
        "value_format",
        "calculation_mode",
        "system_formula_key",
        "is_system",
        "is_active",
        "sort_order"
      )
      SELECT
        o.id,
        seed.code,
        seed.name,
        seed.category,
        seed.unit_label,
        seed.value_format,
        'AUTO_CRM',
        seed.code,
        true,
        true,
        seed.sort_order
      FROM "organizations" o
      CROSS JOIN (
        VALUES
          ('REVENUE', 'Doanh thu', 'FINANCIAL', 'đ', 'CURRENCY', 10),
          ('PROFIT', 'Lợi nhuận', 'FINANCIAL', 'đ', 'CURRENCY', 20),
          ('DOSSIER_COUNT', 'Số lượng hồ sơ', 'PARTNER_CUSTOMER', 'hồ sơ', 'COUNT', 30),
          ('CLOSE_RATE', 'Tỉ lệ chốt (%)', 'FINANCIAL', '%', 'PERCENT', 40)
      ) AS seed(code, name, category, unit_label, value_format, sort_order)
      WHERE o.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1
          FROM "kpi_metric_definitions" d
          WHERE d.organization_id = o.id
            AND d.code = seed.code
            AND d.deleted_at IS NULL
        );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "idx_kpi_metric_definitions_org_code_partial";
    `);
    await queryRunner.query(`
      DROP TABLE IF EXISTS "kpi_metric_definitions";
    `);
    // Pre-existing unique partial indexes belong to migrations 1796800000000 / 1796900000000;
    // metric_code remains VARCHAR(64) on rollback to avoid failing if custom org codes exist.
  }
}
