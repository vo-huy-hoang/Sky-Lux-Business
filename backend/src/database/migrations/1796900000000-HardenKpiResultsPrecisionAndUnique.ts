import { MigrationInterface, QueryRunner } from 'typeorm';

export class HardenKpiResultsPrecisionAndUnique1796900000000 implements MigrationInterface {
  name = 'HardenKpiResultsPrecisionAndUnique1796900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "kpi_results"
      ALTER COLUMN "achievement_rate" TYPE numeric(10,2);
    `);

    await queryRunner.query(`
      WITH ranked_results AS (
        SELECT
          id,
          ROW_NUMBER() OVER (
            PARTITION BY organization_id, user_id, metric_code, period_type, period_start, period_end
            ORDER BY is_locked DESC, updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
          ) AS row_num
        FROM "kpi_results"
        WHERE deleted_at IS NULL
      )
      UPDATE "kpi_results"
      SET deleted_at = NOW()
      WHERE id IN (
        SELECT id FROM ranked_results WHERE row_num > 1
      );
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_kpi_results_unique_period_partial"
      ON "kpi_results" ("organization_id", "user_id", "metric_code", "period_type", "period_start", "period_end")
      WHERE deleted_at IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "idx_kpi_results_unique_period_partial";
    `);

    await queryRunner.query(`
      ALTER TABLE "kpi_results"
      ALTER COLUMN "achievement_rate" TYPE numeric(5,2)
      USING LEAST("achievement_rate", 999.99)::numeric(5,2);
    `);
  }
}
