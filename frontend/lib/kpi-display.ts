import {
  KpiAssignee,
  KpiCalculationMode,
  KpiCrmFormula,
  KpiCustomerSegment,
  KpiMetric,
  KpiMetricCategory,
  KpiMetricDefinition,
  KpiMetricMetaSummary,
  KpiPeriodType,
  KpiResultData,
  KpiScopeFilters,
  KpiTargetSource,
  KpiValueFormat,
} from '@/types/kpi';
import {
  AuthorizationSubject,
  hasPermission,
  isExecutiveAdmin,
} from '@/lib/authorization-policy';

export const KPI_CATEGORY_ORDER: KpiMetricCategory[] = [
  KpiMetricCategory.FINANCIAL,
  KpiMetricCategory.PARTNER_CUSTOMER,
  KpiMetricCategory.ACTIVITY,
];

export const DEFAULT_KPI_METRIC_DEFINITIONS: KpiMetricMetaSummary[] = [
  {
    code: KpiMetric.REVENUE,
    name: 'Doanh thu',
    category: KpiMetricCategory.FINANCIAL,
    unitLabel: 'đ',
    valueFormat: KpiValueFormat.CURRENCY,
    calculationMode: KpiCalculationMode.AUTO_CRM,
    isSystem: true,
    isActive: true,
  },
  {
    code: KpiMetric.PROFIT,
    name: 'Lợi nhuận',
    category: KpiMetricCategory.FINANCIAL,
    unitLabel: 'đ',
    valueFormat: KpiValueFormat.CURRENCY,
    calculationMode: KpiCalculationMode.AUTO_CRM,
    isSystem: true,
    isActive: true,
  },
  {
    code: KpiMetric.DOSSIER_COUNT,
    name: 'Số lượng hồ sơ',
    category: KpiMetricCategory.PARTNER_CUSTOMER,
    unitLabel: 'hồ sơ',
    valueFormat: KpiValueFormat.COUNT,
    calculationMode: KpiCalculationMode.AUTO_CRM,
    isSystem: true,
    isActive: true,
  },
  {
    code: KpiMetric.CLOSE_RATE,
    name: 'Tỉ lệ chốt (%)',
    category: KpiMetricCategory.FINANCIAL,
    unitLabel: '%',
    valueFormat: KpiValueFormat.PERCENT,
    calculationMode: KpiCalculationMode.AUTO_CRM,
    isSystem: true,
    isActive: true,
  },
];

export function canSelfManageKpi(subject?: AuthorizationSubject | null): boolean {
  if (!subject) {
    return false;
  }
  if (isExecutiveAdmin(subject)) {
    return false;
  }
  const permissions = subject.permissions || [];
  if (
    hasPermission(permissions, 'kpi.view.all') ||
    hasPermission(permissions, 'kpi.view.team')
  ) {
    return false;
  }
  return hasPermission(permissions, 'kpi.manage');
}

export function getKpiCategoryLabel(category: KpiMetricCategory | string): string {
  switch (category) {
    case KpiMetricCategory.FINANCIAL:
      return 'Tài chính & Hồ sơ';
    case KpiMetricCategory.PARTNER_CUSTOMER:
      return 'Khách hàng & Đối tác';
    case KpiMetricCategory.ACTIVITY:
      return 'Hoạt động & Đóng góp';
    default:
      return String(category || '');
  }
}

export function getKpiCalculationModeMeta(
  mode?: KpiCalculationMode | string,
): { label: string; className: string } {
  switch (mode) {
    case KpiCalculationMode.AUTO_CRM:
      return { label: 'Tự động CRM', className: 'skylux-status-info' };
    case KpiCalculationMode.TASK_DRIVEN:
      return { label: 'Gắn Task / Hoàn tất', className: 'skylux-status-warning' };
    default:
      return { label: 'Nhập tay', className: 'skylux-status-neutral' };
  }
}

export const CUSTOMER_SEGMENT_LABELS: Record<KpiCustomerSegment, string> = {
  COMPANY: 'Khách doanh nghiệp',
  ORGANIZATION: 'Tổ chức / Đoàn thể',
  INDIVIDUAL: 'Khách cá nhân / Gia đình',
};

export interface KpiScopeFilterBadge {
  key: string;
  label: string;
}

export function normalizeClientScopeFilters(
  raw?: KpiScopeFilters | null,
  formulaKey?: KpiCrmFormula | KpiMetric | string,
): KpiScopeFilters | undefined {
  if (!raw) return undefined;
  const cleaned: KpiScopeFilters = {};
  if (formulaKey === KpiCrmFormula.SUPPLIER_COUNT) {
    if (raw.supplierTypeIds?.length) cleaned.supplierTypeIds = raw.supplierTypeIds;
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
  }
  if (formulaKey === KpiCrmFormula.CUSTOMER_COUNT) {
    if (raw.customerTypes?.length) cleaned.customerTypes = raw.customerTypes;
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
  }
  if (raw.customerTypes?.length) cleaned.customerTypes = raw.customerTypes;
  if (raw.businessLineIds?.length) cleaned.businessLineIds = raw.businessLineIds;
  if (raw.marketTypeIds?.length) cleaned.marketTypeIds = raw.marketTypeIds;
  if (!formulaKey && raw.supplierTypeIds?.length) {
    cleaned.supplierTypeIds = raw.supplierTypeIds;
  }
  if (raw.dossierStatuses?.length) cleaned.dossierStatuses = raw.dossierStatuses;
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

export function buildKpiScopeFilterBadges(
  filters?: KpiScopeFilters | null,
  lookups?: {
    businessLines?: Array<{ id: string; name: string }>;
    marketTypes?: Array<{ id: string; name: string }>;
    supplierTypes?: Array<{ id: string; name: string }>;
  },
): KpiScopeFilterBadge[] {
  if (!filters) return [];
  const badges: KpiScopeFilterBadge[] = [];
  for (const segment of filters.customerTypes || []) {
    badges.push({
      key: `cust:${segment}`,
      label: CUSTOMER_SEGMENT_LABELS[segment] || segment,
    });
  }
  if (filters.businessLineIds?.length) {
    for (const id of filters.businessLineIds) {
      const match = lookups?.businessLines?.find((item) => item.id === id);
      badges.push({
        key: `biz:${id}`,
        label: match?.name || 'Theo mảng KD',
      });
    }
  }
  if (filters.marketTypeIds?.length) {
    for (const id of filters.marketTypeIds) {
      const match = lookups?.marketTypes?.find((item) => item.id === id);
      badges.push({
        key: `mkt:${id}`,
        label: match?.name || 'Theo thị trường',
      });
    }
  }
  if (filters.supplierTypeIds?.length) {
    for (const id of filters.supplierTypeIds) {
      const match = lookups?.supplierTypes?.find((item) => item.id === id);
      badges.push({
        key: `sup:${id}`,
        label: match?.name || 'Theo loại NCC',
      });
    }
  }
  return badges;
}

export function formatKpiScopeFilterLabels(
  filters?: KpiScopeFilters | null,
  lookups?: {
    businessLines?: Array<{ id: string; name: string }>;
    marketTypes?: Array<{ id: string; name: string }>;
    supplierTypes?: Array<{ id: string; name: string }>;
  },
): string[] {
  return buildKpiScopeFilterBadges(filters, lookups).map((badge) => badge.label);
}

export function getKpiMetricLabel(
  metric: KpiMetric | string,
  metricMeta?: Partial<KpiMetricMetaSummary | KpiMetricDefinition> | null,
): string {
  if (metricMeta?.name) {
    return metricMeta.name;
  }
  switch (metric) {
    case KpiMetric.REVENUE:
      return 'Doanh thu';
    case KpiMetric.PROFIT:
      return 'Lợi nhuận';
    case KpiMetric.DOSSIER_COUNT:
      return 'Số lượng hồ sơ';
    case KpiMetric.CLOSE_RATE:
      return 'Tỉ lệ chốt';
    default:
      return String(metric);
  }
}

export function formatKpiMetricValue(
  metric: KpiMetric | string,
  value: number,
  metricMeta?: Partial<KpiMetricMetaSummary | KpiMetricDefinition> | null,
): string {
  const numeric = Number(value) || 0;
  if (metricMeta) {
    if (metricMeta.valueFormat === KpiValueFormat.CURRENCY) {
      return `${numeric.toLocaleString('vi-VN')} ${metricMeta.unitLabel || 'đ'}`;
    }
    if (metricMeta.valueFormat === KpiValueFormat.PERCENT) {
      return `${numeric}${metricMeta.unitLabel || '%'}`;
    }
    return metricMeta.unitLabel
      ? `${numeric.toLocaleString('vi-VN')} ${metricMeta.unitLabel}`
      : `${numeric}`;
  }
  if (metric === KpiMetric.REVENUE || metric === KpiMetric.PROFIT) {
    return `${numeric.toLocaleString('vi-VN')} đ`;
  }
  if (metric === KpiMetric.CLOSE_RATE) {
    return `${numeric}%`;
  }
  return `${numeric}`;
}

export function getKpiPeriodLabel(periodType?: KpiPeriodType | string): string {
  switch (periodType) {
    case KpiPeriodType.MONTHLY:
      return 'Tháng';
    case KpiPeriodType.QUARTERLY:
      return 'Quý';
    case KpiPeriodType.YEARLY:
      return 'Năm';
    default:
      return String(periodType || '');
  }
}

export function getKpiSourceMeta(source?: KpiTargetSource | string): {
  label: string;
  className: string;
} {
  if (source === KpiTargetSource.SELF_SET) {
    return { label: 'Tự lập', className: 'skylux-status-warning' };
  }
  return { label: 'Công ty giao', className: 'skylux-status-info' };
}

export function getKpiAchievementStatus(
  actualValue: number,
  achievementRate: number,
): {
  label: string;
  className: string;
} {
  const actual = Number(actualValue) || 0;
  const rate = Number(achievementRate) || 0;
  if (rate >= 100) {
    return { label: 'Đạt KPI ✓', className: 'skylux-status-valid' };
  }
  if (actual <= 0 && rate <= 0) {
    return { label: 'Chưa có phát sinh', className: 'skylux-status-neutral' };
  }
  const displayPercent = Math.min(99, Math.round(rate));
  return {
    label: `Đang chạy (${displayPercent}%)`,
    className: 'skylux-status-info',
  };
}

export function getKpiProgressStrokeColor(achievementRate: number): string {
  const rate = Number(achievementRate) || 0;
  if (rate >= 100) return 'var(--color-success)';
  if (rate < 50) return 'var(--color-warning)';
  return 'var(--color-primary-700)';
}

export interface KpiEmployeeOption {
  value: string;
  label: string;
}

export function buildKpiEmployeeFilterOptions(
  assignees: KpiAssignee[],
  kpis: KpiResultData[],
  preservedSelectedOption?: KpiEmployeeOption | null,
): KpiEmployeeOption[] {
  const byId = new Map<string, { label: string; sortKey: string }>();

  for (const assignee of assignees) {
    if (!assignee?.id) continue;
    const fullName = assignee.fullName || assignee.email || assignee.id;
    const label = assignee.employeeCode
      ? `${fullName} (${assignee.employeeCode})`
      : fullName;
    byId.set(assignee.id, { label, sortKey: fullName });
  }

  for (const item of kpis) {
    const userId = item?.target?.userId;
    if (!userId || byId.has(userId)) continue;
    const fullName =
      item.target.user?.fullName || item.target.user?.email || userId;
    byId.set(userId, { label: fullName, sortKey: fullName });
  }

  if (preservedSelectedOption?.value && !byId.has(preservedSelectedOption.value)) {
    byId.set(preservedSelectedOption.value, {
      label: preservedSelectedOption.label,
      sortKey: preservedSelectedOption.label,
    });
  }

  return Array.from(byId.entries())
    .sort(([, a], [, b]) => a.sortKey.localeCompare(b.sortKey, 'vi'))
    .map(([value, info]) => ({
      value,
      label: info.label,
    }));
}

export function getKpiTargetCalculationMode(
  metricCode?: string,
  metricMeta?: Partial<KpiMetricMetaSummary | KpiMetricDefinition> | null,
): KpiCalculationMode {
  if (metricMeta?.calculationMode) {
    return metricMeta.calculationMode;
  }
  if (
    metricCode &&
    (Object.values(KpiMetric) as string[]).includes(metricCode)
  ) {
    return KpiCalculationMode.AUTO_CRM;
  }
  return KpiCalculationMode.MANUAL;
}
