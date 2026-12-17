import { BadRequestException } from '@nestjs/common';

/**
 * Maximum KPI monetary/count magnitude aligned safely below DB numeric(18,2) (10^16 - 0.01)
 * and JavaScript Number.MAX_SAFE_INTEGER / 100 (~9e13) to prevent overflow or float rounding drift.
 */
export const MAX_KPI_NUMERIC_VALUE = 9_999_999_999_999.99;

/**
 * Maximum persisted achievement rate percentage aligned with DB kpi_results.achievement_rate numeric(10,2).
 */
export const MAX_KPI_ACHIEVEMENT_RATE = 99_999_999.99;

export function assertSafeKpiNumber(
  value: unknown,
  fieldLabel: string,
  options?: { min?: number },
): number {
  const numericValue = Number(value);
  const min = options?.min ?? 0;

  if (!Number.isFinite(numericValue)) {
    throw new BadRequestException(`${fieldLabel} phải là số hợp lệ`);
  }
  if (numericValue < min) {
    throw new BadRequestException(`${fieldLabel} phải lớn hơn hoặc bằng ${min}`);
  }
  if (numericValue > MAX_KPI_NUMERIC_VALUE) {
    throw new BadRequestException(
      `${fieldLabel} vượt quá giới hạn tối đa cho phép (${MAX_KPI_NUMERIC_VALUE})`,
    );
  }
  return numericValue;
}

export function clampKpiAchievementRate(rawRate: number): number {
  if (!Number.isFinite(rawRate) || rawRate <= 0) {
    return 0;
  }
  const rounded = Number(rawRate.toFixed(2));
  return Math.min(rounded, MAX_KPI_ACHIEVEMENT_RATE);
}
