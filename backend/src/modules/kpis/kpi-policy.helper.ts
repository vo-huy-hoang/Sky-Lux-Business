import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { DataSource, IsNull, ObjectLiteral, Repository } from 'typeorm';
import {
  createTenantScopedRepository,
  TenantScopedRepositoryType,
} from '../../common/tenant';
import {
  DossierStatus,
  KpiCalculationMode,
  KpiCrmFormula,
  KpiMetric,
  KpiMetricCategory,
  KpiPeriodType,
  KpiTargetSource,
  KpiValueFormat,
} from '../../common/enums';
import { hasPermission } from '../../common/utils/permission.util';
import { formatVnd } from '../../common/utils/formatters.util';
import { resolvePeriodRange } from '../../common/utils/period-range.util';
import { COUNTABLE_POST_APPROVAL_DOSSIER_STATUSES } from '../financials/financial-read-model.sql';
import { User } from '../users/entities/user.entity';
import { KpiCompletionLogEntry, KpiResult } from './entities/kpi-result.entity';
import { KpiMetricDefinition } from './entities/kpi-metric-definition.entity';
import { KpiTarget } from './entities/kpi-target.entity';
import { clampKpiAchievementRate } from './kpi-bounds.constants';
import {
  KpiScopeFilters,
  computeScopeKey,
  normalizeScopeFilters,
  resolveEffectiveScopeFilters,
} from './types/kpi-scope-filters';

export interface KpiAccessContext {
  userId: string;
  departmentId?: string;
  fullName?: string;
  roles?: string[];
  permissions?: string[];
}

export interface KpiMetricMetaSummary {
  code: string;
  name: string;
  category: KpiMetricCategory;
  unitLabel: string;
  valueFormat: KpiValueFormat;
  calculationMode: KpiCalculationMode;
  systemFormulaKey?: string | null;
  scopeFilters?: KpiScopeFilters | null;
  isSystem: boolean;
  isActive: boolean;
  sortOrder: number;
}

export const BUILTIN_METRIC_SEEDS: Array<{
  code: KpiMetric;
  name: string;
  category: KpiMetricCategory;
  unitLabel: string;
  valueFormat: KpiValueFormat;
  calculationMode: KpiCalculationMode;
  systemFormulaKey: KpiMetric;
  sortOrder: number;
}> = [
  {
    code: KpiMetric.REVENUE,
    name: 'Doanh thu',
    category: KpiMetricCategory.FINANCIAL,
    unitLabel: 'đ',
    valueFormat: KpiValueFormat.CURRENCY,
    calculationMode: KpiCalculationMode.AUTO_CRM,
    systemFormulaKey: KpiMetric.REVENUE,
    sortOrder: 10,
  },
  {
    code: KpiMetric.PROFIT,
    name: 'Lợi nhuận',
    category: KpiMetricCategory.FINANCIAL,
    unitLabel: 'đ',
    valueFormat: KpiValueFormat.CURRENCY,
    calculationMode: KpiCalculationMode.AUTO_CRM,
    systemFormulaKey: KpiMetric.PROFIT,
    sortOrder: 20,
  },
  {
    code: KpiMetric.DOSSIER_COUNT,
    name: 'Số lượng hồ sơ',
    category: KpiMetricCategory.PARTNER_CUSTOMER,
    unitLabel: 'hồ sơ',
    valueFormat: KpiValueFormat.COUNT,
    calculationMode: KpiCalculationMode.AUTO_CRM,
    systemFormulaKey: KpiMetric.DOSSIER_COUNT,
    sortOrder: 30,
  },
  {
    code: KpiMetric.CLOSE_RATE,
    name: 'Tỉ lệ chốt (%)',
    category: KpiMetricCategory.FINANCIAL,
    unitLabel: '%',
    valueFormat: KpiValueFormat.PERCENT,
    calculationMode: KpiCalculationMode.AUTO_CRM,
    systemFormulaKey: KpiMetric.CLOSE_RATE,
    sortOrder: 40,
  },
];

export const BUILTIN_FORMULA_SET = new Set<string>(
  Object.values(KpiCrmFormula),
);

export const WON_DOSSIER_STATUSES: DossierStatus[] = [
  ...COUNTABLE_POST_APPROVAL_DOSSIER_STATUSES,
];

export function assertValidKpiActor(actor?: KpiAccessContext): void {
  if (!actor?.userId) {
    throw new ForbiddenException(
      'Không xác định được người thực hiện thao tác KPI',
    );
  }
}

export function getKpiReadScope(access?: KpiAccessContext): {
  canViewAll: boolean;
  canViewTeam: boolean;
} {
  const permissions = access?.permissions ?? [];
  const canViewAll =
    access?.roles?.some((role) =>
      ['SUPER_ADMIN', 'CEO_ADMIN'].includes(role),
    ) || hasPermission(permissions, 'kpi.view.all');
  const canViewTeam =
    canViewAll || hasPermission(permissions, 'kpi.view.team');
  return {
    canViewAll: Boolean(canViewAll),
    canViewTeam: Boolean(canViewTeam),
  };
}

export function getKpiWriteScope(actor: KpiAccessContext): {
  isGlobalManager: boolean;
  isManager: boolean;
} {
  const permissions = actor.permissions ?? [];
  const isExecutiveOrWildcard =
    Boolean(
      actor.roles?.some((role) => ['SUPER_ADMIN', 'CEO_ADMIN'].includes(role)),
    ) || permissions.includes('*');
  const hasManage =
    isExecutiveOrWildcard || hasPermission(permissions, 'kpi.manage');
  const { canViewAll, canViewTeam } = getKpiReadScope(actor);

  return {
    isGlobalManager: Boolean(hasManage && canViewAll),
    isManager: Boolean(hasManage && canViewTeam),
  };
}

export function wrapOptionalTenantRepo<T extends ObjectLiteral>(
  repo?: Repository<T>,
): TenantScopedRepositoryType<T> | undefined {
  return repo ? createTenantScopedRepository(repo) : undefined;
}

export function hasRepoMethod<T extends ObjectLiteral>(
  repo: Repository<T> | undefined,
  methodName: keyof Repository<T> & string,
): boolean {
  if (!repo) {
    return false;
  }
  const raw =
    (repo as unknown as { raw?: Repository<T> }).raw ?? repo;
  return typeof (raw as unknown as Record<string, unknown>)[methodName] === 'function';
}

export function assertCanViewKpiTarget(
  actor: KpiAccessContext,
  target: KpiTarget,
): void {
  assertValidKpiActor(actor);
  const { canViewAll, canViewTeam } = getKpiReadScope(actor);
  if (canViewAll) {
    return;
  }
  if (canViewTeam) {
    if (
      actor.departmentId &&
      target.user?.departmentId === actor.departmentId
    ) {
      return;
    }
    if (!actor.departmentId && target.userId === actor.userId) {
      return;
    }
    throw new ForbiddenException(
      'Bạn không có quyền xem chi tiết KPI của phòng ban khác',
    );
  }
  if (target.userId !== actor.userId) {
    throw new ForbiddenException(
      'Bạn chỉ có thể xem dẫn chứng KPI của chính mình',
    );
  }
}

export function assertDepartmentKpiScope(
  isGlobalManager: boolean,
  isManager: boolean,
  actor: KpiAccessContext,
  targetUser: Pick<User, 'departmentId'>,
): void {
  if (
    !isGlobalManager &&
    isManager &&
    (!actor.departmentId || targetUser.departmentId !== actor.departmentId)
  ) {
    throw new ForbiddenException(
      'Bạn chỉ có thể giao hoặc sửa KPI cho nhân viên trong phòng ban của mình',
    );
  }
}

export function isValidCalendarDate(dateStr: string): boolean {
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

export function validatePeriodRange(
  periodStart: string,
  periodEnd: string,
): void {
  if (
    !isValidCalendarDate(periodStart) ||
    !isValidCalendarDate(periodEnd)
  ) {
    throw new BadRequestException(
      'periodStart và periodEnd phải là ngày hợp lệ (YYYY-MM-DD)',
    );
  }
  if (Date.parse(periodStart) > Date.parse(periodEnd)) {
    throw new BadRequestException(
      'periodStart phải nhỏ hơn hoặc bằng periodEnd',
    );
  }
}

export function resolveKpiPeriodDates(
  periodType: KpiPeriodType,
  periodStart?: string,
  periodEnd?: string,
  legacyDate?: string,
): { periodStart: string; periodEnd: string } {
  if (periodStart && periodEnd) {
    validatePeriodRange(periodStart, periodEnd);
    return { periodStart, periodEnd };
  }

  const resolved = resolvePeriodRange(periodType, periodStart || legacyDate);
  return {
    periodStart: resolved.periodStart,
    periodEnd: resolved.periodEnd,
  };
}

export function resolveTargetEvaluationMeta(
  metricCode: string,
  def?: KpiMetricMetaSummary,
): { calculationMode: KpiCalculationMode; formulaKey: string | null } {
  const calculationMode =
    def?.calculationMode ??
    (BUILTIN_FORMULA_SET.has(metricCode)
      ? KpiCalculationMode.AUTO_CRM
      : KpiCalculationMode.MANUAL);
  const formulaKey =
    def?.systemFormulaKey ??
    (BUILTIN_FORMULA_SET.has(metricCode) ? metricCode : null);
  return { calculationMode, formulaKey };
}

export function calculateKpiAchievementRate(
  actualValue: number,
  targetValue: number,
): number {
  const targetNum = Number(targetValue) || 0;
  return targetNum > 0
    ? clampKpiAchievementRate((actualValue / targetNum) * 100)
    : 0;
}

export function getWonDossierStatuses(
  filters?: KpiScopeFilters | null,
): DossierStatus[] {
  return filters?.dossierStatuses && filters.dossierStatuses.length > 0
    ? filters.dossierStatuses
    : WON_DOSSIER_STATUSES;
}

export function isPgUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const candidate = error as {
    code?: string;
    driverError?: { code?: string };
  };
  return candidate.code === '23505' || candidate.driverError?.code === '23505';
}

export function countCompletionLogAttachments(
  logs?: KpiCompletionLogEntry[] | null,
): number {
  if (!Array.isArray(logs)) return 0;
  return logs.reduce(
    (sum, entry) =>
      sum +
      (Array.isArray(entry.attachmentIds) ? entry.attachmentIds.length : 0),
    0,
  );
}

export function normalizeOrSlugifyKpiCode(
  rawCode?: string,
  fallbackName?: string,
): string {
  const sourceText = rawCode?.trim() ? rawCode : fallbackName || '';
  const ascii = sourceText
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
  const normalized = ascii
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);

  if (!normalized) {
    throw new BadRequestException(
      'Mã loại KPI không hợp lệ. Vui lòng nhập tên hoặc mã không dấu.',
    );
  }
  return normalized;
}

export function formatKpiMetricLabel(
  metricCode: string,
  metricDef?: KpiMetricMetaSummary,
): string {
  if (metricDef?.name) {
    return metricDef.name;
  }
  const seedMatch = BUILTIN_METRIC_SEEDS.find(
    (seed) => String(seed.code) === metricCode,
  );
  return seedMatch?.name ?? metricCode;
}

export function formatKpiTargetValue(
  metricCode: string,
  targetValue: number,
  metricDef?: KpiMetricMetaSummary,
): string {
  const numeric = Number(targetValue) || 0;
  if (metricDef) {
    if (metricDef.valueFormat === KpiValueFormat.CURRENCY) {
      return formatVnd(numeric, metricDef.unitLabel || 'đ');
    }
    if (metricDef.valueFormat === KpiValueFormat.PERCENT) {
      return `${numeric}${metricDef.unitLabel || '%'}`;
    }
    return metricDef.unitLabel
      ? `${numeric.toLocaleString('vi-VN')} ${metricDef.unitLabel}`
      : `${numeric}`;
  }
  if (
    metricCode === String(KpiMetric.REVENUE) ||
    metricCode === String(KpiMetric.PROFIT)
  ) {
    return formatVnd(numeric);
  }
  if (metricCode === String(KpiMetric.CLOSE_RATE)) {
    return `${numeric}%`;
  }
  return `${numeric}`;
}

export function mapKpiMetricDefinition(def: KpiMetricDefinition) {
  return {
    id: def.id,
    organizationId: def.organizationId,
    code: def.code,
    name: def.name,
    description: def.description ?? undefined,
    category: def.category,
    unitLabel: def.unitLabel,
    valueFormat: def.valueFormat,
    calculationMode: def.calculationMode,
    systemFormulaKey: def.systemFormulaKey ?? null,
    scopeFilters: normalizeScopeFilters(def.scopeFilters),
    isSystem: Boolean(def.isSystem),
    isActive: Boolean(def.isActive),
    sortOrder: Number(def.sortOrder ?? 100),
    createdAt: def.createdAt,
    updatedAt: def.updatedAt,
  };
}

export function mapKpiTarget(
  target: KpiTarget,
  metricDef?: KpiMetricMetaSummary,
) {
  const effectiveScopeFilters = resolveEffectiveScopeFilters(
    target.scopeFilters,
    metricDef?.scopeFilters,
  );
  return {
    id: target.id,
    organizationId: target.organizationId,
    userId: target.userId,
    metricCode: target.metricCode,
    periodType: target.periodType,
    periodStart: target.periodStart,
    periodEnd: target.periodEnd,
    targetValue: Number(target.targetValue),
    source: target.source || KpiTargetSource.COMPANY_ASSIGNED,
    createdBy: target.createdBy,
    scopeFilters: normalizeScopeFilters(target.scopeFilters),
    scopeKey: target.scopeKey || computeScopeKey(effectiveScopeFilters),
    createdAt: target.createdAt,
    updatedAt: target.updatedAt,
    metricMeta: metricDef
      ? {
          code: metricDef.code,
          name: metricDef.name,
          category: metricDef.category,
          unitLabel: metricDef.unitLabel,
          valueFormat: metricDef.valueFormat,
          calculationMode: metricDef.calculationMode,
          systemFormulaKey: metricDef.systemFormulaKey ?? null,
          scopeFilters: metricDef.scopeFilters ?? null,
          isSystem: metricDef.isSystem,
          isActive: metricDef.isActive,
        }
      : undefined,
    user: target.user
      ? {
          id: target.user.id,
          fullName: target.user.fullName,
          email: target.user.email,
          departmentId: target.user.departmentId,
        }
      : undefined,
  };
}

export async function runInKpiTransaction<T>(
  dataSource: DataSource | undefined,
  defaultTargetRepo: Repository<KpiTarget>,
  defaultResultRepo: Repository<KpiResult>,
  work: (ctx: {
    targetRepo: Repository<KpiTarget>;
    resultRepo: Repository<KpiResult>;
    isTransactional: boolean;
  }) => Promise<T>,
): Promise<T> {
  if (dataSource && typeof dataSource.transaction === 'function') {
    return dataSource.transaction(async (manager) =>
      work({
        targetRepo: createTenantScopedRepository(manager.getRepository(KpiTarget)),
        resultRepo: createTenantScopedRepository(manager.getRepository(KpiResult)),
        isTransactional: true,
      }),
    );
  }
  return work({
    targetRepo: defaultTargetRepo,
    resultRepo: defaultResultRepo,
    isTransactional: false,
  });
}

export async function findAndLockKpiTarget(
  targetRepo: Repository<KpiTarget>,
  userRepo: Repository<User> | undefined,
  organizationId: string,
  targetId: string,
  isTransactional: boolean,
): Promise<KpiTarget | null> {
  if (isTransactional && hasRepoMethod(targetRepo, 'createQueryBuilder')) {
    const locked = await targetRepo
      .createQueryBuilder('target')
      .setLock('pessimistic_write')
      .where('target.id = :id', { id: targetId })
      .andWhere('target.organizationId = :organizationId', { organizationId })
      .getOne();
    if (locked) {
      if (!locked.user && userRepo && hasRepoMethod(userRepo, 'findOne')) {
        const owner = await userRepo.findOne({
          where: { id: locked.userId, organizationId },
        });
        if (owner) {
          locked.user = owner;
        }
      }
      return locked;
    }
    return null;
  }

  return targetRepo.findOne({
    where: { id: targetId, organizationId },
    relations: { user: true },
  });
}

export async function findExistingResultForTarget(
  resultRepo: Repository<KpiResult>,
  organizationId: string,
  target: KpiTarget,
  scopeHash: string,
  lockWrite = false,
): Promise<KpiResult | undefined> {
  if (
    lockWrite &&
    hasRepoMethod(resultRepo, 'createQueryBuilder') &&
    target.id
  ) {
    const byTarget = await resultRepo
      .createQueryBuilder('result')
      .setLock('pessimistic_write')
      .where('result.organizationId = :organizationId', { organizationId })
      .andWhere('result.targetId = :targetId', { targetId: target.id })
      .getOne();
    if (byTarget) {
      return byTarget;
    }
    if (scopeHash === '') {
      const legacyUnscoped = await resultRepo
        .createQueryBuilder('result')
        .setLock('pessimistic_write')
        .where('result.organizationId = :organizationId', { organizationId })
        .andWhere('result.userId = :userId', { userId: target.userId })
        .andWhere('result.metricCode = :metricCode', {
          metricCode: target.metricCode,
        })
        .andWhere('result.periodType = :periodType', {
          periodType: target.periodType,
        })
        .andWhere('result.periodStart = :periodStart', {
          periodStart: target.periodStart,
        })
        .andWhere('result.periodEnd = :periodEnd', {
          periodEnd: target.periodEnd,
        })
        .andWhere('result.targetId IS NULL')
        .getOne();
      if (legacyUnscoped) {
        return legacyUnscoped;
      }
    }
    return undefined;
  }

  if (!hasRepoMethod(resultRepo, 'findOne')) {
    return undefined;
  }
  const found = await resultRepo.findOne({
    where: target.id
      ? [
          { organizationId, targetId: target.id },
          ...(scopeHash === ''
            ? [
                {
                  organizationId,
                  userId: target.userId,
                  metricCode: target.metricCode,
                  periodType: target.periodType,
                  periodStart: target.periodStart,
                  periodEnd: target.periodEnd,
                  targetId: IsNull(),
                },
              ]
            : []),
        ]
      : {
          organizationId,
          userId: target.userId,
          metricCode: target.metricCode,
          periodType: target.periodType,
          periodStart: target.periodStart,
          periodEnd: target.periodEnd,
        },
  });
  return found ?? undefined;
}
