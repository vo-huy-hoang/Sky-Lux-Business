import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCrmDeletePermissions1798000000000
  implements MigrationInterface
{
  name = 'AddCrmDeletePermissions1798000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [code, name] of [
      ['customer.delete', 'Xóa khách hàng'],
      ['supplier.delete', 'Xóa nhà cung cấp'],
    ]) {
      await queryRunner.query(
        `INSERT INTO "permissions" ("id", "code", "name", "module", "created_at", "updated_at")
         VALUES (uuid_generate_v4(), $1, $2, 'CRM', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
         ON CONFLICT ("code") DO UPDATE SET "name" = EXCLUDED."name", "module" = EXCLUDED."module", "updated_at" = CURRENT_TIMESTAMP`,
        [code, name],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "role_permissions" WHERE "permission_id" IN (
        SELECT "id" FROM "permissions" WHERE "code" IN ('customer.delete', 'supplier.delete')
      )`,
    );
    await queryRunner.query(
      `DELETE FROM "permissions" WHERE "code" IN ('customer.delete', 'supplier.delete')`,
    );
  }
}
