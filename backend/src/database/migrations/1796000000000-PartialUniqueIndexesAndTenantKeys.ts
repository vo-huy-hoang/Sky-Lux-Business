import { MigrationInterface, QueryRunner } from 'typeorm';

export class PartialUniqueIndexesAndTenantKeys1796000000000
  implements MigrationInterface
{
  name = 'PartialUniqueIndexesAndTenantKeys1796000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // -------------------------------------------------------------------------
    // 1. USERS: email & (organization_id, employee_code) -> Partial Unique
    // -------------------------------------------------------------------------
    await queryRunner.query(`
      DO $$
      DECLARE r RECORD;
      BEGIN
        -- Drop any existing unique constraints on users.email
        FOR r IN (
          SELECT conname
          FROM pg_constraint
          WHERE conrelid = 'users'::regclass AND contype = 'u'
            AND conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'users'::regclass AND attname = 'email')]
        ) LOOP
          EXECUTE 'ALTER TABLE "users" DROP CONSTRAINT IF EXISTS ' || quote_ident(r.conname);
        END LOOP;
      END $$;
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_users_email";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_97672ac88f789774dd47f7c8be";`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_users_email_partial"
      ON "users" ("email")
      WHERE deleted_at IS NULL;
    `);

    await queryRunner.query(`DROP INDEX IF EXISTS "idx_users_org_employee_code";`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_users_org_employee_code_partial"
      ON "users" ("organization_id", "employee_code")
      WHERE deleted_at IS NULL;
    `);

    // -------------------------------------------------------------------------
    // 2. ORGANIZATIONS: code & slug -> Partial Unique
    // -------------------------------------------------------------------------
    await queryRunner.query(`
      DO $$
      DECLARE r RECORD;
      BEGIN
        FOR r IN (
          SELECT conname
          FROM pg_constraint
          WHERE conrelid = 'organizations'::regclass AND contype = 'u'
            AND conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'organizations'::regclass AND attname = 'code')]
        ) LOOP
          EXECUTE 'ALTER TABLE "organizations" DROP CONSTRAINT IF EXISTS ' || quote_ident(r.conname);
        END LOOP;
      END $$;
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_organizations_code";`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_organizations_code_partial"
      ON "organizations" ("code")
      WHERE deleted_at IS NULL;
    `);

    await queryRunner.query(`
      DO $$
      DECLARE r RECORD;
      BEGIN
        FOR r IN (
          SELECT conname
          FROM pg_constraint
          WHERE conrelid = 'organizations'::regclass AND contype = 'u'
            AND conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'organizations'::regclass AND attname = 'slug')]
        ) LOOP
          EXECUTE 'ALTER TABLE "organizations" DROP CONSTRAINT IF EXISTS ' || quote_ident(r.conname);
        END LOOP;
      END $$;
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_organizations_slug";`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_organizations_slug_partial"
      ON "organizations" ("slug")
      WHERE deleted_at IS NULL;
    `);

    // -------------------------------------------------------------------------
    // 3. ROLES: (organization_id, code) -> Partial Unique
    // -------------------------------------------------------------------------
    await queryRunner.query(`
      ALTER TABLE "roles" DROP CONSTRAINT IF EXISTS "uq_roles_org_code";
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_roles_org_code";`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_roles_org_code_partial"
      ON "roles" ("organization_id", "code")
      WHERE deleted_at IS NULL;
    `);

    // -------------------------------------------------------------------------
    // 4. PERMISSIONS: code -> Partial Unique
    // -------------------------------------------------------------------------
    await queryRunner.query(`
      DO $$
      DECLARE r RECORD;
      BEGIN
        FOR r IN (
          SELECT conname
          FROM pg_constraint
          WHERE conrelid = 'permissions'::regclass AND contype = 'u'
            AND conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'permissions'::regclass AND attname = 'code')]
        ) LOOP
          EXECUTE 'ALTER TABLE "permissions" DROP CONSTRAINT IF EXISTS ' || quote_ident(r.conname);
        END LOOP;
      END $$;
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_permissions_code";`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_permissions_code_partial"
      ON "permissions" ("code")
      WHERE deleted_at IS NULL;
    `);

    // -------------------------------------------------------------------------
    // 5. UNITS: code -> Partial Unique
    // -------------------------------------------------------------------------
    await queryRunner.query(`
      DO $$
      DECLARE r RECORD;
      BEGIN
        FOR r IN (
          SELECT conname
          FROM pg_constraint
          WHERE conrelid = 'units'::regclass AND contype = 'u'
            AND conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'units'::regclass AND attname = 'code')]
        ) LOOP
          EXECUTE 'ALTER TABLE "units" DROP CONSTRAINT IF EXISTS ' || quote_ident(r.conname);
        END LOOP;
      END $$;
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_units_code";`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_units_code_partial"
      ON "units" ("code")
      WHERE deleted_at IS NULL;
    `);

    // -------------------------------------------------------------------------
    // 6. CUSTOMERS: composite (organization_id, code) Partial Unique
    // -------------------------------------------------------------------------
    await queryRunner.query(`
      WITH ranked_duplicates AS (
        SELECT id,
               ROW_NUMBER() OVER (
                 PARTITION BY organization_id, code 
                 ORDER BY created_at ASC, id ASC
               ) as rn
        FROM "customers"
        WHERE deleted_at IS NULL
      )
      UPDATE "customers"
      SET code = code || '-DUP-' || SUBSTRING(id::text FROM 1 FOR 8)
      WHERE id IN (SELECT id FROM ranked_duplicates WHERE rn > 1);
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_customers_org_code_partial"
      ON "customers" ("organization_id", "code")
      WHERE deleted_at IS NULL;
    `);

    // -------------------------------------------------------------------------
    // 7. SUPPLIERS: composite (organization_id, code) Partial Unique
    // -------------------------------------------------------------------------
    await queryRunner.query(`
      WITH ranked_duplicates AS (
        SELECT id,
               ROW_NUMBER() OVER (
                 PARTITION BY organization_id, code 
                 ORDER BY created_at ASC, id ASC
               ) as rn
        FROM "suppliers"
        WHERE deleted_at IS NULL
      )
      UPDATE "suppliers"
      SET code = code || '-DUP-' || SUBSTRING(id::text FROM 1 FOR 8)
      WHERE id IN (SELECT id FROM ranked_duplicates WHERE rn > 1);
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_suppliers_org_code_partial"
      ON "suppliers" ("organization_id", "code")
      WHERE deleted_at IS NULL;
    `);

    // -------------------------------------------------------------------------
    // 8. DEPARTMENTS: composite (organization_id, code) Partial Unique
    // -------------------------------------------------------------------------
    await queryRunner.query(`
      WITH ranked_duplicates AS (
        SELECT id,
               ROW_NUMBER() OVER (
                 PARTITION BY organization_id, code 
                 ORDER BY created_at ASC, id ASC
               ) as rn
        FROM "departments"
        WHERE deleted_at IS NULL
      )
      UPDATE "departments"
      SET code = code || '-DUP-' || SUBSTRING(id::text FROM 1 FOR 8)
      WHERE id IN (SELECT id FROM ranked_duplicates WHERE rn > 1);
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_departments_org_code_partial"
      ON "departments" ("organization_id", "code")
      WHERE deleted_at IS NULL;
    `);

    // -------------------------------------------------------------------------
    // 9. ORGANIZATION_SETTINGS: align uq_org_settings_key constraint
    // -------------------------------------------------------------------------
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'uq_org_settings_key'
        ) THEN
          ALTER TABLE "organization_settings"
          ADD CONSTRAINT "uq_org_settings_key" UNIQUE ("organization_id", "key");
        END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Drop partial unique indexes
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_departments_org_code_partial";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_suppliers_org_code_partial";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_customers_org_code_partial";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_units_code_partial";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_permissions_code_partial";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_roles_org_code_partial";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_organizations_slug_partial";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_organizations_code_partial";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_users_org_employee_code_partial";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_users_email_partial";`);

    // Re-create hard unique constraints / indexes
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_users_email" ON "users" ("email");
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_users_org_employee_code" ON "users" ("organization_id", "employee_code");
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_organizations_code" ON "organizations" ("code");
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_organizations_slug" ON "organizations" ("slug");
    `);
    await queryRunner.query(`
      ALTER TABLE "roles" ADD CONSTRAINT "uq_roles_org_code" UNIQUE ("organization_id", "code");
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_permissions_code" ON "permissions" ("code");
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_units_code" ON "units" ("code");
    `);
  }
}
