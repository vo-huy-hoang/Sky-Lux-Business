import {
  IsOptional,
  IsEnum,
  IsDateString,
  IsBoolean,
  IsInt,
  IsIn,
  Min,
  Max,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { KpiPeriodType } from '../../../common/enums';

export const DASHBOARD_TREND_BOUNDS = {
  MIN_MONTHS: 1,
  MAX_MONTHS: 36,
  MIN_YEAR: 2000,
  MAX_YEAR: 2100,
} as const;

export class QueryDashboardDto {
  @IsOptional()
  @IsEnum(KpiPeriodType)
  periodType?: KpiPeriodType = KpiPeriodType.MONTHLY;

  @IsOptional()
  @IsDateString()
  date?: string;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  allTime?: boolean;
}

export class QuerySalesDossierTrendDto {
  @IsOptional()
  @IsIn(['DAILY', 'MONTHLY', 'YEARLY'])
  period: 'DAILY' | 'MONTHLY' | 'YEARLY' = 'DAILY';
}

export class QueryOperatorMonthlyTrendDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(DASHBOARD_TREND_BOUNDS.MIN_MONTHS)
  @Max(DASHBOARD_TREND_BOUNDS.MAX_MONTHS)
  months?: number = 6;
}

export class QueryCeoMonthlyTrendDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(DASHBOARD_TREND_BOUNDS.MIN_YEAR)
  @Max(DASHBOARD_TREND_BOUNDS.MAX_YEAR)
  year?: number;

  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  allTime?: boolean;
}
