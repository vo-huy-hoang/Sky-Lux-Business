import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { DEFAULT_BUSINESS_TIMEZONE } from '../../common/utils/period-range.util';
import { User } from '../users/entities/user.entity';

function importPeriodAt(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DEFAULT_BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  return `${parts.find((part) => part.type === 'year')?.value}-${parts.find((part) => part.type === 'month')?.value}`;
}

function salesNamePrefix(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  const givenNames = words.length > 1 ? words.slice(1) : words;
  return givenNames.join('-')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 21)
    .replace(/-+$/g, '') || 'SALE';
}

/**
 * Reserve numbers within the import transaction. Deleted dossiers keep their
 * numbers until they are purged, so restoring one cannot reuse its number.
 */
export async function createDossierImportCodeAllocator(
  manager: EntityManager,
  organizationId: string,
  importUserId: string | undefined,
  now = new Date(),
) {
  if (!importUserId) {
    throw new BadRequestException('Không xác định được tài khoản đã import hồ sơ');
  }
  const importer = await manager.findOne(User, {
    where: { id: importUserId, organizationId },
    withDeleted: true,
    select: { id: true, fullName: true },
  });
  if (!importer?.fullName?.trim()) {
    throw new BadRequestException('Không tìm thấy tên tài khoản đã import hồ sơ');
  }

  const period = importPeriodAt(now);
  const codePrefix = `${salesNamePrefix(importer.fullName)}${period.slice(2)}`.replace(/-/g, '');

  // Serialize imports in the organization, including sales with identical names.
  await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `dossier-import:${organizationId}`,
  ]);
  const existing: Array<{
    code: string;
    display_code: string | null;
    import_user_id: string | null;
    import_period: string | null;
    import_count: number | null;
  }> = await manager.query(
    `SELECT code, display_code, import_user_id, import_period, import_count
     FROM dossiers
     WHERE organization_id = $1
       AND ((import_user_id = $2 AND import_period = $3)
         OR UPPER(code) LIKE $4 OR UPPER(display_code) LIKE $4)`,
    [organizationId, importUserId, period, `${codePrefix}%`],
  );
  const usedNumbers = new Set<number>();
  const usedCodes = new Set<string>();
  for (const row of existing) {
    if (row.import_user_id === importUserId && row.import_period === period && row.import_count != null) {
      usedNumbers.add(Number(row.import_count));
    }
    if (row.code) usedCodes.add(row.code.toUpperCase());
    if (row.display_code) usedCodes.add(row.display_code.toUpperCase());
  }

  let next = 1;
  return () => {
    while (usedNumbers.has(next) || usedCodes.has(`${codePrefix}${next}`)) next++;
    const importCount = next++;
    const code = `${codePrefix}${importCount}`;
    usedNumbers.add(importCount);
    usedCodes.add(code);
    return { code, importCount, importPeriod: period, importUserId };
  };
}
