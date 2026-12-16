import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTaskKpiTargetLink1797300000000 implements MigrationInterface {
  name = 'AddTaskKpiTargetLink1797300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "tasks"
      ADD COLUMN IF NOT EXISTS "kpi_target_id" uuid NULL,
      ADD COLUMN IF NOT EXISTS "completion_note" text NULL
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'fk_tasks_kpi_target'
        ) THEN
          ALTER TABLE "tasks"
          ADD CONSTRAINT "fk_tasks_kpi_target"
          FOREIGN KEY ("kpi_target_id") REFERENCES "kpi_targets"("id") ON DELETE SET NULL;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_tasks_org_kpi_target"
      ON "tasks" ("organization_id", "kpi_target_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_tasks_org_kpi_target"`);
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "fk_tasks_kpi_target"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP COLUMN IF EXISTS "completion_note"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP COLUMN IF EXISTS "kpi_target_id"`,
    );
  }
}
