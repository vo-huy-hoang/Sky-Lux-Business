import { MigrationInterface, QueryRunner } from 'typeorm';

const TRASH_PERMISSIONS: Array<[string, string]> = [
  ['trash.access', 'Truy cập thùng rác'],
  ['trash.users.view', 'Xem tài khoản người dùng đã xóa'],
  ['trash.users.restore', 'Khôi phục tài khoản người dùng'],
  ['trash.customers.view', 'Xem khách hàng đã xóa'],
  ['trash.customers.restore', 'Khôi phục khách hàng'],
  ['trash.contacts.view', 'Xem liên hệ đã xóa'],
  ['trash.contacts.restore', 'Khôi phục liên hệ'],
  ['trash.suppliers.view', 'Xem nhà cung cấp đã xóa'],
  ['trash.suppliers.restore', 'Khôi phục nhà cung cấp'],
  ['trash.departments.view', 'Xem phòng ban đã xóa'],
  ['trash.departments.restore', 'Khôi phục phòng ban'],
  ['trash.organizations.view', 'Xem doanh nghiệp đã xóa'],
  ['trash.organizations.restore', 'Khôi phục doanh nghiệp'],
  ['trash.tasks.view', 'Xem công việc đã xóa'],
  ['trash.tasks.restore', 'Khôi phục công việc'],
  ['trash.documents.view', 'Xem tài liệu đã xóa'],
  ['trash.documents.restore', 'Khôi phục tài liệu'],
  ['trash.attachments.view', 'Xem tệp đính kèm đã xóa'],
  ['trash.attachments.restore', 'Khôi phục tệp đính kèm'],
  ['trash.reports.view', 'Xem báo cáo đã lưu bị xóa'],
  ['trash.reports.restore', 'Khôi phục báo cáo đã lưu'],
  ['trash.estimates.view', 'Xem dự toán đã xóa'],
  ['trash.estimates.restore', 'Khôi phục dự toán'],
];

export class AddTrashPermissions1797700000000 implements MigrationInterface {
  name = 'AddTrashPermissions1797700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [code, name] of TRASH_PERMISSIONS) {
      await queryRunner.query(
        `INSERT INTO "permissions" ("id", "code", "name", "module", "created_at", "updated_at")
         VALUES (uuid_generate_v4(), $1, $2, 'TRASH', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
         ON CONFLICT ("code") DO UPDATE SET "name" = EXCLUDED."name", "module" = EXCLUDED."module", "updated_at" = CURRENT_TIMESTAMP`,
        [code, name],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "role_permissions" WHERE "permission_id" IN (
        SELECT "id" FROM "permissions" WHERE "code" LIKE 'trash.%'
      )`,
    );
    await queryRunner.query(
      `DELETE FROM "permissions" WHERE "code" LIKE 'trash.%'`,
    );
  }
}
