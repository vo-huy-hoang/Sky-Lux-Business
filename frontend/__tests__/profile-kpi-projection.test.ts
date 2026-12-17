import {
  KpiMetric,
  KpiPeriodType,
  KpiResultData,
  KpiTargetSource,
} from '@/types/kpi';
import { projectProfileKpiSummary } from '@/lib/profile-kpi-projection';

function makeKpiItem(
  metricCode: KpiMetric,
  targetValue: number,
  actualValue: number,
  achievementRate: number,
  source: KpiTargetSource = KpiTargetSource.COMPANY_ASSIGNED,
): KpiResultData {
  return {
    target: {
      id: `target-${metricCode}-${source}`,
      organizationId: 'org-1',
      userId: 'sales-1',
      metricCode,
      periodType: KpiPeriodType.MONTHLY,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      targetValue,
      source,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    actualValue,
    achievementRate,
  };
}

describe('projectProfileKpiSummary', () => {
  it('returns empty summary when no KPI targets exist for the month', () => {
    const summary = projectProfileKpiSummary([]);

    expect(summary.hasTargets).toBe(false);
    expect(summary.targetCount).toBe(0);
    expect(summary.overallAchievementRate).toBeUndefined();
    expect(summary.revenue).toBeUndefined();
    expect(summary.profit).toBeUndefined();
    expect(summary.dossierCount).toBeUndefined();
    expect(summary.closeRate).toBeUndefined();
    expect(summary.orderedItems).toEqual([]);
  });

  it('summarizes CEO-assigned REVENUE and PROFIT targets accurately without requiring CLOSE_RATE', () => {
    const items = [
      makeKpiItem(KpiMetric.PROFIT, 12_000_000, 685_111, 5.71, KpiTargetSource.COMPANY_ASSIGNED),
      makeKpiItem(KpiMetric.REVENUE, 100_000_000, 3_468_568, 3.47, KpiTargetSource.COMPANY_ASSIGNED),
    ];

    const summary = projectProfileKpiSummary(items);

    expect(summary.hasTargets).toBe(true);
    expect(summary.targetCount).toBe(2);
    expect(summary.companyTargetCount).toBe(2);
    expect(summary.selfSetTargetCount).toBe(0);
    expect(summary.revenue?.actualValue).toBe(3_468_568);
    expect(summary.revenue?.target.targetValue).toBe(100_000_000);
    expect(summary.profit?.actualValue).toBe(685_111);
    expect(summary.profit?.target.targetValue).toBe(12_000_000);
    expect(summary.overallAchievementRate).toBe(4.59);
    expect(summary.orderedItems.map((i) => i.target.metricCode)).toEqual([
      KpiMetric.REVENUE,
      KpiMetric.PROFIT,
    ]);
  });

  it('preserves both COMPANY_ASSIGNED and SELF_SET items and avoids double-counting overallAchievementRate for same metric', () => {
    const items = [
      makeKpiItem(KpiMetric.REVENUE, 150_000_000, 75_000_000, 50, KpiTargetSource.SELF_SET),
      makeKpiItem(KpiMetric.REVENUE, 100_000_000, 75_000_000, 75, KpiTargetSource.COMPANY_ASSIGNED),
      makeKpiItem(KpiMetric.DOSSIER_COUNT, 10, 4, 40, KpiTargetSource.SELF_SET),
    ];

    const summary = projectProfileKpiSummary(items);

    expect(summary.hasTargets).toBe(true);
    expect(summary.targetCount).toBe(3);
    expect(summary.companyTargetCount).toBe(1);
    expect(summary.selfSetTargetCount).toBe(2);
    expect(summary.revenue?.target.source).toBe(KpiTargetSource.COMPANY_ASSIGNED);
    expect(summary.revenue?.target.targetValue).toBe(100_000_000);
    expect(summary.dossierCount?.actualValue).toBe(4);
    // Representative rates per metric: REVENUE=75 (company), DOSSIER_COUNT=40 (self) -> mean = 57.5
    expect(summary.overallAchievementRate).toBe(57.5);
    expect(summary.orderedItems[0].target.source).toBe(KpiTargetSource.COMPANY_ASSIGNED);
    expect(summary.orderedItems[1].target.source).toBe(KpiTargetSource.SELF_SET);
  });

  it('handles null/undefined input, malformed elements, zero targets, and non-finite or negative rates safely', () => {
    expect(projectProfileKpiSummary(null).hasTargets).toBe(false);
    expect(projectProfileKpiSummary(undefined).hasTargets).toBe(false);

    const dirtyItems: any[] = [
      null,
      undefined,
      { actualValue: 100, achievementRate: 50 }, // missing target
      makeKpiItem(KpiMetric.REVENUE, 0, 0, 0, KpiTargetSource.COMPANY_ASSIGNED),
      makeKpiItem(KpiMetric.PROFIT, 10_000_000, -500_000, -5, KpiTargetSource.SELF_SET),
      {
        ...makeKpiItem(KpiMetric.CLOSE_RATE, 20, 10, Number.POSITIVE_INFINITY, KpiTargetSource.COMPANY_ASSIGNED),
      },
    ];

    const summary = projectProfileKpiSummary(dirtyItems);
    expect(summary.targetCount).toBe(3);
    expect(summary.overallAchievementRate).toBe(0);
    expect(summary.profit?.target.metricCode).toBe(KpiMetric.PROFIT);
    expect(summary.closeRate?.target.metricCode).toBe(KpiMetric.CLOSE_RATE);
  });
});
