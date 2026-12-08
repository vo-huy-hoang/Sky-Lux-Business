import { KpiMetric, KpiPeriodType, KpiTargetSource } from '@/types/kpi';
import {
  AuthorizationSubject,
  hasPermission,
  isExecutiveAdmin,
} from '@/lib/authorization-policy';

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

export function getKpiMetricLabel(metric: KpiMetric | string): string {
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

export function formatKpiMetricValue(metric: KpiMetric | string, value: number): string {
  const numeric = Number(value) || 0;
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
