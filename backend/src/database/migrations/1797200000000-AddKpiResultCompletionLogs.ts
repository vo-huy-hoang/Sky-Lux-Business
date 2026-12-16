import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddKpiResultCompletionLogs1797200000000 implements MigrationInterface {
  name = 'AddKpiResultCompletionLogs1797200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "kpi_results"
      ADD COLUMN IF NOT EXISTS "completion_logs" jsonb NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "kpi_results"
      DROP COLUMN IF EXISTS "completion_logs"
    `);
  }
}
