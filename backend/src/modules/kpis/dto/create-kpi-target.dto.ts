import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsEnum,
  IsDateString,
  IsUUID,
  IsNumber,
  Max,
  Min,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { KpiPeriodType, KpiTargetSource } from '../../../common/enums';
import { KpiScopeFiltersDto } from './kpi-scope-filters.dto';
import { MAX_KPI_NUMERIC_VALUE } from '../kpi-bounds.constants';

export class CreateKpiTargetDto {
  @ApiProperty({ example: 'REVENUE' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsNotEmpty()
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: 'Mã KPI chỉ gồm chữ không dấu, số, dấu gạch dưới hoặc gạch ngang',
  })
  metricCode: string;

  @ApiProperty({ enum: KpiPeriodType })
  @IsNotEmpty()
  @IsEnum(KpiPeriodType)
  periodType: KpiPeriodType;

  @ApiProperty()
  @IsNotEmpty()
  @IsDateString()
  periodStart: string;

  @ApiProperty()
  @IsNotEmpty()
  @IsDateString()
  periodEnd: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  userId?: string;

  @ApiPropertyOptional({ enum: KpiTargetSource })
  @IsOptional()
  @IsEnum(KpiTargetSource)
  source?: KpiTargetSource;

  @ApiPropertyOptional({ type: KpiScopeFiltersDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => KpiScopeFiltersDto)
  scopeFilters?: KpiScopeFiltersDto | null;

  @ApiProperty()
  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  @Max(MAX_KPI_NUMERIC_VALUE, {
    message: `Chỉ tiêu mục tiêu không được vượt quá ${MAX_KPI_NUMERIC_VALUE}`,
  })
  @Type(() => Number)
  targetValue: number;
}
