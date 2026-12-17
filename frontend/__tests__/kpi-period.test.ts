import dayjs from 'dayjs';
import { KpiPeriodType } from '@/types/kpi';
import {
  getAntdPickerForPeriodType,
  resolveKpiPeriodBounds,
} from '@/lib/kpi-period';
import { getKpiAchievementStatus } from '@/lib/kpi-display';

describe('getKpiAchievementStatus', () => {
  it('distinguishes not started, running (capping < 100% at 99%), and achieved KPI states', () => {
    expect(getKpiAchievementStatus(0, 0).label).toBe('Chưa có phát sinh');
    expect(getKpiAchievementStatus(500_000, 49.6).label).toBe('Đang chạy (50%)');
    expect(getKpiAchievementStatus(9_960_000, 99.6).label).toBe('Đang chạy (99%)');
    expect(getKpiAchievementStatus(10_000_000, 100).label).toBe('Đạt KPI ✓');
    expect(getKpiAchievementStatus(12_000_000, 120).label).toBe('Đạt KPI ✓');
  });
});

describe('resolveKpiPeriodBounds (1:1 parity with backend resolvePeriodRange)', () => {
  it('resolves MONTHLY period bounds including leap-year February and December', () => {
    expect(resolveKpiPeriodBounds(KpiPeriodType.MONTHLY, dayjs('2024-02-15'))).toEqual({
      periodStart: '2024-02-01',
      periodEnd: '2024-02-29',
    });
    expect(resolveKpiPeriodBounds(KpiPeriodType.MONTHLY, dayjs('2026-02-10'))).toEqual({
      periodStart: '2026-02-01',
      periodEnd: '2026-02-28',
    });
    expect(resolveKpiPeriodBounds(KpiPeriodType.MONTHLY, '2026-12-08')).toEqual({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
    });
  });

  it('resolves exact QUARTERLY start/end dates for Q1..Q4 regardless of month in quarter', () => {
    expect(resolveKpiPeriodBounds(KpiPeriodType.QUARTERLY, dayjs('2026-01-20'))).toEqual({
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
    });
    expect(resolveKpiPeriodBounds(KpiPeriodType.QUARTERLY, dayjs('2026-05-10'))).toEqual({
      periodStart: '2026-04-01',
      periodEnd: '2026-06-30',
    });
    expect(resolveKpiPeriodBounds(KpiPeriodType.QUARTERLY, dayjs('2026-09-30'))).toEqual({
      periodStart: '2026-07-01',
      periodEnd: '2026-09-30',
    });
    expect(resolveKpiPeriodBounds(KpiPeriodType.QUARTERLY, dayjs('2026-11-15'))).toEqual({
      periodStart: '2026-10-01',
      periodEnd: '2026-12-31',
    });
  });

  it('resolves exact YEARLY bounds from Jan 1 to Dec 31', () => {
    expect(resolveKpiPeriodBounds(KpiPeriodType.YEARLY, dayjs('2026-07-18'))).toEqual({
      periodStart: '2026-01-01',
      periodEnd: '2026-12-31',
    });
  });

  it('maps KpiPeriodType to AntD DatePicker picker modes', () => {
    expect(getAntdPickerForPeriodType(KpiPeriodType.MONTHLY)).toBe('month');
    expect(getAntdPickerForPeriodType(KpiPeriodType.QUARTERLY)).toBe('quarter');
    expect(getAntdPickerForPeriodType(KpiPeriodType.YEARLY)).toBe('year');
  });

  it('aligns ISO timestamps and Date instants to Asia/Ho_Chi_Minh (UTC+7) and rejects invalid date strings', () => {
    // 2026-03-31T18:00:00Z is 2026-04-01 01:00:00 in Asia/Ho_Chi_Minh -> Q2
    expect(resolveKpiPeriodBounds(KpiPeriodType.QUARTERLY, '2026-03-31T18:00:00Z')).toEqual({
      periodStart: '2026-04-01',
      periodEnd: '2026-06-30',
    });

    const todayExpected = resolveKpiPeriodBounds(KpiPeriodType.MONTHLY, new Date());
    expect(resolveKpiPeriodBounds(KpiPeriodType.MONTHLY, '2026-02-31')).toEqual(todayExpected);
    expect(resolveKpiPeriodBounds(KpiPeriodType.MONTHLY, '2026-13-01')).toEqual(todayExpected);
    expect(resolveKpiPeriodBounds(KpiPeriodType.MONTHLY, 'not-a-date')).toEqual(todayExpected);
    expect(resolveKpiPeriodBounds(KpiPeriodType.MONTHLY, null)).toEqual(todayExpected);
  });
});
