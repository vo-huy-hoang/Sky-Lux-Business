import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDossierImportNumber1798400000000 implements MigrationInterface {
  name = 'AddDossierImportNumber1798400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE dossiers
        ADD COLUMN IF NOT EXISTS import_user_id uuid,
        ADD COLUMN IF NOT EXISTS import_period varchar(7),
        ADD COLUMN IF NOT EXISTS import_count integer
    `);

    // Preserve existing codes. Number identifiable imported dossiers in
    // creation order, including those currently in the trash.
    await queryRunner.query(`
      WITH imported AS (
        SELECT DISTINCT ON (d.id)
          d.id, d.organization_id, d.created_at,
          COALESCE(s.uploaded_by, d.created_by, d.sales_user_id) AS owner_id,
          TO_CHAR(d.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM') AS period
        FROM dossiers d
        JOIN estimates e ON e.dossier_id = d.id
          AND e.organization_id = d.organization_id
          AND e.source_import_session_id IS NOT NULL
        LEFT JOIN import_sessions s ON s.id = e.source_import_session_id
          AND s.organization_id = d.organization_id
        WHERE COALESCE(s.uploaded_by, d.created_by, d.sales_user_id) IS NOT NULL
          AND d.import_count IS NULL
        ORDER BY d.id, e.version_no ASC, e.created_at ASC, e.id ASC
      ), numbered AS (
        SELECT id, owner_id, period,
          ROW_NUMBER() OVER (
            PARTITION BY organization_id, owner_id, period
            ORDER BY created_at ASC, id ASC
          ) AS number
        FROM imported
      )
      UPDATE dossiers d
      SET import_user_id = n.owner_id, import_period = n.period,
          import_count = n.number::integer
      FROM numbered n WHERE d.id = n.id
    `);

    // Keep numbers reserved for soft-deleted dossiers until a permanent purge.
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_dossiers_import_number
      ON dossiers (organization_id, import_user_id, import_period, import_count)
      WHERE import_count IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS idx_dossiers_import_number');
    await queryRunner.query(`
      ALTER TABLE dossiers
        DROP COLUMN IF EXISTS import_count,
        DROP COLUMN IF EXISTS import_period,
        DROP COLUMN IF EXISTS import_user_id
    `);
  }
}
