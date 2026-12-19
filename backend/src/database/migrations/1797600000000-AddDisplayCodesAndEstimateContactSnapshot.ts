import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDisplayCodesAndEstimateContactSnapshot1797600000000 implements MigrationInterface {
  name = 'AddDisplayCodesAndEstimateContactSnapshot1797600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Dossiers & Customers display_code columns
    await queryRunner.query(`
      ALTER TABLE "dossiers"
      ADD COLUMN IF NOT EXISTS "display_code" VARCHAR(50);
    `);

    await queryRunner.query(`
      ALTER TABLE "customers"
      ADD COLUMN IF NOT EXISTS "display_code" VARCHAR(50);
    `);

    // Backfill customers.display_code from code (case-insensitive & UUID-suffix deduplication)
    await queryRunner.query(`
      WITH cleaned AS (
        SELECT
          id,
          organization_id,
          created_at,
          COALESCE(
            NULLIF(
              TRIM(BOTH '-_' FROM LEFT(REGEXP_REPLACE(UPPER(TRIM(code)), '[^A-Z0-9_-]+', '-', 'g'), 40)),
              ''
            ),
            'KH-' || UPPER(SUBSTRING(id::text FROM 1 FOR 8))
          ) AS norm_code
        FROM "customers"
        WHERE deleted_at IS NULL
          AND display_code IS NULL
          AND NULLIF(TRIM(code), '') IS NOT NULL
      ),
      ranked AS (
        SELECT
          id,
          CASE
            WHEN CHAR_LENGTH(norm_code) < 3
              THEN LEFT(norm_code || '-' || UPPER(SUBSTRING(id::text FROM 1 FOR 8)), 40)
            ELSE norm_code
          END AS valid_code,
          ROW_NUMBER() OVER (
            PARTITION BY organization_id, norm_code
            ORDER BY created_at ASC, id ASC
          ) AS rn
        FROM cleaned
      )
      UPDATE "customers" AS c
      SET "display_code" = CASE
        WHEN r.rn = 1 THEN r.valid_code
        ELSE TRIM(TRAILING '-_' FROM LEFT(r.valid_code, 27)) || '-DUP-' || UPPER(SUBSTRING(r.id::text FROM 1 FOR 8))
      END
      FROM ranked AS r
      WHERE c.id = r.id;
    `);

    // Backfill dossiers.display_code from code (deduplicating any repeated import codes)
    await queryRunner.query(`
      WITH cleaned AS (
        SELECT
          id,
          organization_id,
          created_at,
          COALESCE(
            NULLIF(
              TRIM(BOTH '-_' FROM LEFT(REGEXP_REPLACE(UPPER(TRIM(code)), '[^A-Z0-9_-]+', '-', 'g'), 40)),
              ''
            ),
            'HS-' || UPPER(SUBSTRING(id::text FROM 1 FOR 8))
          ) AS norm_code
        FROM "dossiers"
        WHERE deleted_at IS NULL
          AND display_code IS NULL
          AND NULLIF(TRIM(code), '') IS NOT NULL
      ),
      ranked AS (
        SELECT
          id,
          CASE
            WHEN CHAR_LENGTH(norm_code) < 3
              THEN LEFT(norm_code || '-' || UPPER(SUBSTRING(id::text FROM 1 FOR 8)), 40)
            ELSE norm_code
          END AS valid_code,
          ROW_NUMBER() OVER (
            PARTITION BY organization_id, norm_code
            ORDER BY created_at ASC, id ASC
          ) AS rn
        FROM cleaned
      )
      UPDATE "dossiers" AS d
      SET "display_code" = CASE
        WHEN r.rn = 1 THEN r.valid_code
        ELSE TRIM(TRAILING '-_' FROM LEFT(r.valid_code, 27)) || '-DUP-' || UPPER(SUBSTRING(r.id::text FROM 1 FOR 8))
      END
      FROM ranked AS r
      WHERE d.id = r.id;
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_customers_org_display_code_partial"
      ON "customers" ("organization_id", UPPER("display_code"))
      WHERE "deleted_at" IS NULL AND "display_code" IS NOT NULL;
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_dossiers_org_display_code_partial"
      ON "dossiers" ("organization_id", UPPER("display_code"))
      WHERE "deleted_at" IS NULL AND "display_code" IS NOT NULL;
    `);

    // 2. Display code change history table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "display_code_histories" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "organization_id" UUID NOT NULL,
        "entity_type" VARCHAR(30) NOT NULL,
        "entity_id" UUID NOT NULL,
        "old_display_code" VARCHAR(50) NULL,
        "new_display_code" VARCHAR(50) NOT NULL,
        "reason" TEXT NOT NULL,
        "changed_by" UUID NULL,
        "entity_status_at_change" VARCHAR(50) NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "deleted_at" TIMESTAMPTZ NULL,
        CONSTRAINT "fk_display_code_histories_organization"
          FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "fk_display_code_histories_changed_by"
          FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_display_code_histories_entity"
      ON "display_code_histories" ("organization_id", "entity_type", "entity_id", "created_at" DESC);
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_display_code_histories_org_created"
      ON "display_code_histories" ("organization_id", "created_at" DESC);
    `);

    // 3. Estimate point-in-time customer contact snapshot columns
    await queryRunner.query(`
      ALTER TABLE "estimates"
      ADD COLUMN IF NOT EXISTS "customer_phone_snapshot" VARCHAR(30) NULL,
      ADD COLUMN IF NOT EXISTS "customer_email_snapshot" VARCHAR(255) NULL,
      ADD COLUMN IF NOT EXISTS "contact_snapshot_at" TIMESTAMPTZ NULL;
    `);

    await queryRunner.query(`
      UPDATE "estimates" AS e
      SET
        "customer_phone_snapshot" = NULLIF(TRIM(c."phone"), ''),
        "customer_email_snapshot" = NULLIF(LOWER(TRIM(c."email")), ''),
        "contact_snapshot_at" = COALESCE(e."approved_at", e."submitted_at", e."created_at")
      FROM "dossiers" AS d
      JOIN "customers" AS c
        ON c."id" = d."customer_id"
        AND c."organization_id" = d."organization_id"
      WHERE e."dossier_id" = d."id"
        AND d."organization_id" = e."organization_id"
        AND e."contact_snapshot_at" IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "estimates"
      DROP COLUMN IF EXISTS "contact_snapshot_at",
      DROP COLUMN IF EXISTS "customer_email_snapshot",
      DROP COLUMN IF EXISTS "customer_phone_snapshot";
    `);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_display_code_histories_org_created";`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_display_code_histories_entity";`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "display_code_histories";`);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_dossiers_org_display_code_partial";`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_customers_org_display_code_partial";`,
    );
    await queryRunner.query(
      `ALTER TABLE "dossiers" DROP COLUMN IF EXISTS "display_code";`,
    );
    await queryRunner.query(
      `ALTER TABLE "customers" DROP COLUMN IF EXISTS "display_code";`,
    );
  }
}
