import { MigrationInterface, QueryRunner } from 'typeorm';

export class DropDossierPassengersTable1797900000000 implements MigrationInterface {
  name = 'DropDossierPassengersTable1797900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "dossier_passengers"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "dossier_passengers" (
        "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        "organization_id" UUID NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
        "dossier_id" UUID NOT NULL REFERENCES "dossiers"("id") ON DELETE CASCADE,
        "passenger_type_id" UUID REFERENCES "passenger_types"("id") ON DELETE SET NULL,
        "full_name" VARCHAR(255) NOT NULL,
        "date_of_birth" DATE,
        "gender" VARCHAR(20),
        "passport_number" VARCHAR(50),
        "passport_expiry" DATE,
        "nationality" VARCHAR(50),
        "note" TEXT,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "deleted_at" TIMESTAMPTZ
      )
    `);
  }
}
