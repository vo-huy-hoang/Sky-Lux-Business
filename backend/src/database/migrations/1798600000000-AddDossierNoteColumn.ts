import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDossierNoteColumn1798600000000 implements MigrationInterface {
  name = 'AddDossierNoteColumn1798600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE dossiers
        ADD COLUMN IF NOT EXISTS note text
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE dossiers
        DROP COLUMN IF EXISTS note
    `);
  }
}
