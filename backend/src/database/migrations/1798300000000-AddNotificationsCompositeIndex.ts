import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddNotificationsCompositeIndex1798300000000
  implements MigrationInterface
{
  name = 'AddNotificationsCompositeIndex1798300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_notifications_org_user_read_created"
       ON "notifications" ("organization_id", "user_id", "is_read", "created_at" DESC)
       WHERE "deleted_at" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_notifications_org_user_read_created"`,
    );
  }
}
