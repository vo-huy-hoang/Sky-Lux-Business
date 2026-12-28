import { MigrationInterface, QueryRunner } from 'typeorm';

export class RepairImportedCustomerNames1798500000000 implements MigrationInterface {
  name = 'RepairImportedCustomerNames1798500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Keep the original values so a rollback can preserve subsequent edits.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS import_customer_name_repair_1798500000000 (
        customer_id uuid PRIMARY KEY,
        previous_name text NOT NULL,
        repaired_name text NOT NULL
      )
    `);
    await queryRunner.query(`
      WITH source_names AS (
        SELECT c.id AS customer_id, c.display_name AS previous_name,
          btrim(r.raw_data->>'Tên khách hàng') AS source_name
        FROM customers c
        JOIN dossiers d ON d.customer_id = c.id AND d.organization_id = c.organization_id
        JOIN estimates e ON e.dossier_id = d.id AND e.organization_id = d.organization_id
        JOIN import_sessions s ON s.id = e.source_import_session_id
          AND s.organization_id = d.organization_id
        JOIN import_rows r ON r.session_id = s.id
        WHERE c.deleted_at IS NULL AND d.deleted_at IS NULL AND e.deleted_at IS NULL
          AND s.deleted_at IS NULL AND r.deleted_at IS NULL
          AND r.raw_data->>'__importFormat' = 'SKYLUX_CUSTOMER_BUDGET'
          AND NOT EXISTS (
            SELECT 1 FROM import_rows other
            WHERE other.session_id = s.id AND other.id <> r.id AND other.deleted_at IS NULL
          )
          AND btrim(r.raw_data->>'Mã khách hàng') IN (c.code, c.display_code)
          AND lower(btrim(c.display_name)) IN (
            lower(btrim(r.raw_data->>'Mã khách hàng')),
            lower('Khách hàng ' || btrim(r.raw_data->>'Mã khách hàng'))
          )
          AND char_length(btrim(r.raw_data->>'Tên khách hàng')) BETWEEN 1 AND 255
          AND btrim(r.raw_data->>'Tên khách hàng') <> '-'
          AND lower(btrim(r.raw_data->>'Tên khách hàng')) <> lower(btrim(r.raw_data->>'Mã khách hàng'))
          AND lower(btrim(r.raw_data->>'Tên khách hàng')) <> lower('Khách hàng ' || btrim(r.raw_data->>'Mã khách hàng'))
      ), unambiguous AS (
        SELECT customer_id, previous_name, min(source_name) AS repaired_name
        FROM source_names
        GROUP BY customer_id, previous_name
        HAVING count(DISTINCT lower(source_name)) = 1
      )
      INSERT INTO import_customer_name_repair_1798500000000
        (customer_id, previous_name, repaired_name)
      SELECT customer_id, previous_name, repaired_name FROM unambiguous
      ON CONFLICT (customer_id) DO NOTHING
    `);
    await queryRunner.query(`
      UPDATE customers c SET display_name = r.repaired_name, updated_at = CURRENT_TIMESTAMP
      FROM import_customer_name_repair_1798500000000 r
      WHERE c.id = r.customer_id AND c.display_name = r.previous_name
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE customers c SET display_name = r.previous_name, updated_at = CURRENT_TIMESTAMP
      FROM import_customer_name_repair_1798500000000 r
      WHERE c.id = r.customer_id AND c.display_name = r.repaired_name
    `);
    await queryRunner.query('DROP TABLE IF EXISTS import_customer_name_repair_1798500000000');
  }
}
