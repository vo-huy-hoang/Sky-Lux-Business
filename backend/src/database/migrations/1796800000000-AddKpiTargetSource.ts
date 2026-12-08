import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddKpiTargetSource1796800000000 implements MigrationInterface {
  name = 'AddKpiTargetSource1796800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_type
          WHERE typname = 'kpi_targets_source_enum'
            AND typnamespace = 'public'::regnamespace
        ) THEN
          CREATE TYPE "public"."kpi_targets_source_enum" AS ENUM('COMPANY_ASSIGNED', 'SELF_SET');
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      ALTER TABLE "kpi_targets"
      ADD COLUMN IF NOT EXISTS "source" "public"."kpi_targets_source_enum" NOT NULL DEFAULT 'COMPANY_ASSIGNED';
    `);

    await queryRunner.query(`
      WITH ranked_duplicates AS (
        SELECT id,
               ROW_NUMBER() OVER (
                 PARTITION BY "organization_id", "user_id", "metric_code", "period_type", "period_start", "period_end", "source"
                 ORDER BY "updated_at" DESC, "created_at" DESC, "id" DESC
               ) AS rn
        FROM "kpi_targets"
        WHERE deleted_at IS NULL
      )
      UPDATE "kpi_targets"
      SET "deleted_at" = CURRENT_TIMESTAMP
      WHERE id IN (SELECT id FROM ranked_duplicates WHERE rn > 1);
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_kpi_targets_unique_source_partial"
      ON "kpi_targets" ("organization_id", "user_id", "metric_code", "period_type", "period_start", "period_end", "source")
      WHERE deleted_at IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_kpi_targets_unique_source_partial";`,
    );
    await queryRunner.query(
      `ALTER TABLE "kpi_targets" DROP COLUMN IF EXISTS "source";`,
    );
    await queryRunner.query(
      `DROP TYPE IF EXISTS "public"."kpi_targets_source_enum";`,
    );
  }
}
