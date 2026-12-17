import {
  KpiMetric,
  KpiResultData,
  KpiTargetSource,
} from '@/types/kpi';

const METRIC_ORDER: Record<string, number> = {
  [KpiMetric.REVENUE]: 0,
  [KpiMetric.PROFIT]: 1,
  [KpiMetric.DOSSIER_COUNT]: 2,
  [KpiMetric.CLOSE_RATE]: 3,
};

export interface ProfileKpiSummary {
  hasTargets: boolean;
  targetCount: number;
  companyTargetCount: number;
  selfSetTargetCount: number;
  overallAchievementRate: number | undefined;
  revenue: KpiResultData | undefined;
  profit: KpiResultData | undefined;
  dossierCount: KpiResultData | undefined;
  closeRate: KpiResultData | undefined;
  orderedItems: KpiResultData[];
}

function sourcePriority(source?: KpiTargetSource): number {
  return source === KpiTargetSource.SELF_SET ? 1 : 0;
}

function pickHeadlineMetric(
  orderedItems: KpiResultData[],
  metricCode: KpiMetric,
): KpiResultData | undefined {
  return orderedItems.find((item) => item.target?.metricCode === metricCode);
}

function safeRate(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return num;
}

/**
 * Tổng hợp toàn bộ các KPI tháng hiện có trên trang Hồ sơ cá nhân,
 * sắp xếp theo thứ tự nghiệp vụ và ưu tiên chỉ tiêu công ty giao cho thẻ headline.
 */
export function projectProfileKpiSummary(
  items: KpiResultData[] | undefined | null,
): ProfileKpiSummary {
  const safeItems = Array.isArray(items)
    ? items.filter((item): item is KpiResultData => Boolean(item && item.target))
    : [];

  const orderedItems = [...safeItems].sort((a, b) => {
    const metricDiff =
      (METRIC_ORDER[a.target.metricCode] ?? 99) -
      (METRIC_ORDER[b.target.metricCode] ?? 99);
    if (metricDiff !== 0) return metricDiff;
    return sourcePriority(a.target.source) - sourcePriority(b.target.source);
  });

  const companyTargetCount = orderedItems.filter(
    (item) =>
      (item.target.source || KpiTargetSource.COMPANY_ASSIGNED) ===
      KpiTargetSource.COMPANY_ASSIGNED,
  ).length;
  const selfSetTargetCount = orderedItems.filter(
    (item) => item.target.source === KpiTargetSource.SELF_SET,
  ).length;

  // Đại diện duy nhất mỗi loại chỉ số (ưu tiên COMPANY_ASSIGNED) để tránh đếm trùng khi Sales tự đặt thêm SELF_SET
  const headlineByMetric = new Map<string, KpiResultData>();
  for (const item of orderedItems) {
    const key = String(item.target.metricCode);
    if (!headlineByMetric.has(key)) {
      headlineByMetric.set(key, item);
    }
  }
  const headlineItems = Array.from(headlineByMetric.values());

  const overallAchievementRate =
    headlineItems.length > 0
      ? Number(
          (
            headlineItems.reduce(
              (sum, item) => sum + safeRate(item.achievementRate),
              0,
            ) / headlineItems.length
          ).toFixed(2),
        )
      : undefined;

  return {
    hasTargets: orderedItems.length > 0,
    targetCount: orderedItems.length,
    companyTargetCount,
    selfSetTargetCount,
    overallAchievementRate,
    revenue: pickHeadlineMetric(orderedItems, KpiMetric.REVENUE),
    profit: pickHeadlineMetric(orderedItems, KpiMetric.PROFIT),
    dossierCount: pickHeadlineMetric(orderedItems, KpiMetric.DOSSIER_COUNT),
    closeRate: pickHeadlineMetric(orderedItems, KpiMetric.CLOSE_RATE),
    orderedItems,
  };
}
