import { MigrationInterface, QueryRunner } from 'typeorm';

const NEW_PERMISSIONS: Array<[string, string, string]> = [
  ['customer.view', 'Xem khách hàng', 'CUSTOMER'],
  ['customer.edit', 'Thêm / sửa khách hàng', 'CUSTOMER'],
  ['customer.delete', 'Xóa khách hàng', 'CUSTOMER'],
  ['supplier.view', 'Xem nhà cung cấp', 'SUPPLIER'],
  ['supplier.edit', 'Thêm / sửa nhà cung cấp', 'SUPPLIER'],
  ['supplier.delete', 'Xóa nhà cung cấp', 'SUPPLIER'],
];

const LEGACY_PERMISSIONS = [
  'customer.manage',
  'customer.manage.all',
  'supplier.manage',
  'supplier.manage.all',
];

const ROLLBACK_BACKUP_TABLE =
  'migration_1798100000000_split_customer_supplier_permissions_backup';

export class SplitCustomerSupplierPermissions1798100000000
  implements MigrationInterface
{
  name = 'SplitCustomerSupplierPermissions1798100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // The split merges manage and manage.all assignments into the same new
    // permissions. Keep the original codes, metadata, roles, and scopes so a
    // rollback can restore the exact pre-migration assignments without
    // granting global access to roles that only had ordinary manage access.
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
       WHERE p."code" = ANY($1::text[])`,
      [LEGACY_PERMISSIONS],
    );

    for (const [code, name, module] of NEW_PERMISSIONS) {
      await queryRunner.query(
        `INSERT INTO "permissions" ("id", "code", "name", "module", "created_at", "updated_at")
         VALUES (uuid_generate_v4(), $1, $2, $3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
         ON CONFLICT ("code") DO UPDATE SET "name" = EXCLUDED."name", "module" = EXCLUDED."module", "updated_at" = CURRENT_TIMESTAMP`,
        [code, name, module],
      );
    }

    await queryRunner.query(
      `UPDATE "permissions" SET "module" = 'CUSTOMER', "name" = 'Xem toàn bộ khách hàng (phạm vi nâng cao)'
       WHERE "code" = 'customer.view.all'`,
    );

    for (const [oldCode, newCodes] of [
      ['customer.manage', ['customer.view', 'customer.edit']],
      ['customer.manage.all', ['customer.view', 'customer.edit']],
      ['supplier.manage', ['supplier.view', 'supplier.edit']],
      ['supplier.manage.all', ['supplier.view', 'supplier.edit']],
    ] as Array<[string, string[]]>) {
      for (const newCode of newCodes) {
        await queryRunner.query(
          `INSERT INTO "role_permissions" ("id", "role_id", "permission_id", "scope", "created_at", "updated_at")
           SELECT uuid_generate_v4(), rp."role_id", target."id", rp."scope", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
           FROM "role_permissions" rp
           JOIN "permissions" source ON source."id" = rp."permission_id" AND source."code" = $1
           JOIN "permissions" target ON target."code" = $2
           ON CONFLICT ("role_id", "permission_id") DO NOTHING`,
          [oldCode, newCode],
        );
      }
    }

    await queryRunner.query(
      `DELETE FROM "role_permissions" WHERE "permission_id" IN (
         SELECT "id" FROM "permissions" WHERE "code" IN ('customer.manage', 'customer.manage.all', 'supplier.manage', 'supplier.manage.all')
       )`,
    );
    await queryRunner.query(
      `DELETE FROM "permissions" WHERE "code" IN ('customer.manage', 'customer.manage.all', 'supplier.manage', 'supplier.manage.all')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable(ROLLBACK_BACKUP_TABLE))) {
      throw new Error(
        'Cannot safely revert SplitCustomerSupplierPermissions: the legacy permission snapshot is missing. Restore the original role-permission mappings from a database backup before retrying.',
      );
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

    await queryRunner.query(
      `DELETE FROM "role_permissions" WHERE "permission_id" IN (
        SELECT "id" FROM "permissions" WHERE "code" IN ('customer.view', 'customer.edit', 'supplier.edit')
      )`,
    );
    await queryRunner.query(
      `DELETE FROM "permissions" WHERE "code" IN ('customer.view', 'customer.edit', 'supplier.edit')`,
    );
    await queryRunner.query(
      `UPDATE "permissions" SET "module" = 'CRM', "name" = 'Xem toàn bộ khách hàng' WHERE "code" = 'customer.view.all'`,
    );

    await queryRunner.query(`DROP TABLE "${ROLLBACK_BACKUP_TABLE}"`);
  }
}
