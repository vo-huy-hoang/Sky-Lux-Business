import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAttachmentsTable1797500000000 implements MigrationInterface {
  name = 'CreateAttachmentsTable1797500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "attachments" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "organization_id" UUID NOT NULL,
        "entity_type" VARCHAR(64) NOT NULL,
        "entity_id" VARCHAR(100) NOT NULL,
        "original_name" VARCHAR(255) NOT NULL,
        "object_key" TEXT NOT NULL,
        "mime_type" VARCHAR(120) NOT NULL,
        "file_size" BIGINT NOT NULL,
        "uploaded_by" UUID NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "deleted_at" TIMESTAMPTZ NULL,
        CONSTRAINT "fk_attachments_organization"
          FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "fk_attachments_uploaded_by"
          FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE SET NULL
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_attachments_org_entity"
      ON "attachments" ("organization_id", "entity_type", "entity_id")
      WHERE deleted_at IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_attachments_org_entity";`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "attachments";`);
  }
}
