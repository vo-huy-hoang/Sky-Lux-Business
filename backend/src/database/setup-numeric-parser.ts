import { types } from 'pg';

/**
 * Configure pg driver to parse NUMERIC (OID 1700) as float number in Javascript.
 * Sharing this setup ensures identical numeric type behavior across the running
 * NestJS server, TypeORM CLI, migrations, seed scripts, and test runners.
 */
export function setupNumericParser(): void {
  types.setTypeParser(1700, (val: string | null) => {
    if (val === null || val === undefined) {
      return null;
    }
    const num = Number(val);
    return Number.isFinite(num) ? num : 0;
  });
}

// Auto-register upon import
setupNumericParser();
