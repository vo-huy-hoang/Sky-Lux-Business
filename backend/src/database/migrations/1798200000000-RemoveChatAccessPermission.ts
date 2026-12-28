import { MigrationInterface, QueryRunner } from 'typeorm';

const ROLLBACK_BACKUP_TABLE =
  'migration_1798200000000_remove_chat_access_backup';

export class RemoveChatAccessPermission1798200000000 implements MigrationInterface {
  name = 'RemoveChatAccessPermission1798200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS "${ROLLBACK_BACKUP_TABLE}" AS
       SELECT
         p."id" AS "permission_id",
         p."code" AS "permission_code",
         p."name" AS "permission_name",
         p."module" AS "permission_module",
         rp."role_id",
         rp."scope"
       FROM "permissions" p
       LEFT JOIN "role_permissions" rp ON rp."permission_id" = p."id"
       WHERE p."code" = 'chat.access'`,
    );

    await queryRunner.query(
      `DELETE FROM "role_permissions"
       WHERE "permission_id" IN (
         SELECT "id" FROM "permissions" WHERE "code" = 'chat.access'
       )`,
    );

    await queryRunner.query(
      `DELETE FROM "permissions" WHERE "code" = 'chat.access'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable(ROLLBACK_BACKUP_TABLE))) {
      await queryRunner.query(
        `INSERT INTO "permissions" ("id", "code", "name", "module", "created_at", "updated_at")
         VALUES (uuid_generate_v4(), 'chat.access', 'Sử dụng hệ thống chat', 'CHAT', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
         ON CONFLICT ("code") DO NOTHING`,
      );
      return;
    }

    await queryRunner.query(
      `INSERT INTO "permissions" ("id", "code", "name", "module", "created_at", "updated_at")
       SELECT DISTINCT ON ("permission_code")
         "permission_id", "permission_code", "permission_name", "permission_module",
         CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
       FROM "${ROLLBACK_BACKUP_TABLE}"
       ORDER BY "permission_code", "permission_id"
       ON CONFLICT ("code") DO UPDATE
       SET "name" = EXCLUDED."name", "module" = EXCLUDED."module", "updated_at" = CURRENT_TIMESTAMP`,
    );

    await queryRunner.query(
      `INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "scope", "created_at", "updated_at")
       SELECT uuid_generate_v4(), backup."role_id", permission."id", backup."scope",
         CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
       FROM "${ROLLBACK_BACKUP_TABLE}" backup
       JOIN "roles" role ON role."id" = backup."role_id"
       JOIN "permissions" permission ON permission."code" = backup."permission_code"
       WHERE backup."role_id" IS NOT NULL
       ON CONFLICT ("role_id", "permission_id") DO UPDATE
       SET "scope" = EXCLUDED."scope", "updated_at" = CURRENT_TIMESTAMP`,
    );

    await queryRunner.query(`DROP TABLE "${ROLLBACK_BACKUP_TABLE}"`);
  }
}
