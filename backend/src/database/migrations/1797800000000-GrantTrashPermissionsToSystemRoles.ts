import { MigrationInterface, QueryRunner } from 'typeorm';

export class GrantTrashPermissionsToSystemRoles1797800000000 implements MigrationInterface {
  name = 'GrantTrashPermissionsToSystemRoles1797800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "scope", "created_at", "updated_at")
      SELECT uuid_generate_v4(), role."id", permission."id", 'ALL', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      FROM "roles" role
      CROSS JOIN "permissions" permission
      WHERE role."code" IN ('SUPER_ADMIN', 'CEO_ADMIN')
        AND role."is_system" = TRUE
        AND role."deleted_at" IS NULL
        AND permission."code" LIKE 'trash.%'
      ON CONFLICT ("role_id", "permission_id") DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM "role_permissions" role_permission
      USING "roles" role, "permissions" permission
      WHERE role_permission."role_id" = role."id"
        AND role_permission."permission_id" = permission."id"
        AND role."code" IN ('SUPER_ADMIN', 'CEO_ADMIN')
        AND role."is_system" = TRUE
        AND permission."code" LIKE 'trash.%'
    `);
  }
}
