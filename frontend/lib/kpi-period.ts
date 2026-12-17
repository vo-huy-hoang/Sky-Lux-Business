import dayjs, { Dayjs } from 'dayjs';
import { KpiPeriodType } from '@/types/kpi';

export interface KpiPeriodBounds {
  periodStart: string;
  periodEnd: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export const KPI_BUSINESS_TIMEZONE = 'Asia/Ho_Chi_Minh';

const vnDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: KPI_BUSINESS_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function extractBusinessInstantParts(instant: Date): {
  year: number;
  month: number;
} {
  const safeInstant = Number.isNaN(instant.getTime()) ? new Date() : instant;
  const parts = vnDateFormatter.formatToParts(safeInstant);
  return {
    year: Number(parts.find((p) => p.type === 'year')?.value),
    month: Number(parts.find((p) => p.type === 'month')?.value),
  };
}

function extractCalendarYearMonth(referenceDate?: Dayjs | Date | string | null): {
  year: number;
  month: number;
} {
  if (dayjs.isDayjs(referenceDate)) {
    const safeDayjs = referenceDate.isValid() ? referenceDate : dayjs();
    return {
      year: safeDayjs.year(),
      month: safeDayjs.month() + 1,
    };
  }

  if (typeof referenceDate === 'string') {
    const trimmed = referenceDate.trim();
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month)) {
        return { year, month };
      }
      return extractBusinessInstantParts(new Date());
    }
    if (trimmed) {
      return extractBusinessInstantParts(new Date(trimmed));
    }
    return extractBusinessInstantParts(new Date());
  }

  if (referenceDate instanceof Date) {
    return extractBusinessInstantParts(referenceDate);
  }

  return extractBusinessInstantParts(new Date());
}

/**
 * Tính chính xác periodStart / periodEnd (YYYY-MM-DD) cho kỳ MONTHLY / QUARTERLY / YEARLY,
 * đồng bộ 1:1 với resolvePeriodRange ở Backend.
 */
export function resolveKpiPeriodBounds(
  periodType: KpiPeriodType | string | undefined,
  referenceDate?: Dayjs | Date | string | null,
): KpiPeriodBounds {
  const { year, month } = extractCalendarYearMonth(referenceDate);
  const normalizedType = String(periodType || KpiPeriodType.MONTHLY).toUpperCase();

  let startMonth: number;
  let endMonth: number;

  if (normalizedType === KpiPeriodType.YEARLY) {
    startMonth = 1;
    endMonth = 12;
  } else if (normalizedType === KpiPeriodType.QUARTERLY) {
    const quarter = Math.floor((month - 1) / 3) + 1;
    startMonth = (quarter - 1) * 3 + 1;
    endMonth = startMonth + 2;
  } else {
    startMonth = month;
    endMonth = month;
  }

  const endDay = daysInMonth(year, endMonth);
  return {
    periodStart: `${year}-${pad2(startMonth)}-01`,
    periodEnd: `${year}-${pad2(endMonth)}-${pad2(endDay)}`,
  };
}

export function getAntdPickerForPeriodType(
  periodType?: KpiPeriodType | string,
): 'month' | 'quarter' | 'year' {
  switch (String(periodType || KpiPeriodType.MONTHLY).toUpperCase()) {
    case KpiPeriodType.QUARTERLY:
      return 'quarter';
    case KpiPeriodType.YEARLY:
      return 'year';
    default:
      return 'month';
  }
}
