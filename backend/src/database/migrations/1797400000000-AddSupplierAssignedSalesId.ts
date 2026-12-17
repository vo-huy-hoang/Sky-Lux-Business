import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSupplierAssignedSalesId1797400000000 implements MigrationInterface {
  name = 'AddSupplierAssignedSalesId1797400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "suppliers"
      ADD COLUMN IF NOT EXISTS "assigned_sales_id" uuid NULL
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'fk_suppliers_assigned_sales'
        ) THEN
          ALTER TABLE "suppliers"
          ADD CONSTRAINT "fk_suppliers_assigned_sales"
          FOREIGN KEY ("assigned_sales_id") REFERENCES "users"("id") ON DELETE SET NULL;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_suppliers_org_assigned_sales"
      ON "suppliers" ("organization_id", "assigned_sales_id")
      WHERE deleted_at IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_suppliers_org_assigned_sales"`,
    );
    await queryRunner.query(
      `ALTER TABLE "suppliers" DROP CONSTRAINT IF EXISTS "fk_suppliers_assigned_sales"`,
    );
    await queryRunner.query(
      `ALTER TABLE "suppliers" DROP COLUMN IF EXISTS "assigned_sales_id"`,
    );
  }
}
