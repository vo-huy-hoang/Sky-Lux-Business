import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  OmitType,
} from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  KpiCalculationMode,
  KpiCrmFormula,
  KpiMetricCategory,
  KpiValueFormat,
} from '../../../common/enums';
import { KpiScopeFiltersDto } from './kpi-scope-filters.dto';

export class QueryKpiMetricsDto {
  @ApiPropertyOptional({ default: false })
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsOptional()
  @IsBoolean()
  includeInactive?: boolean;
}

export class CreateKpiMetricDto {
  @ApiPropertyOptional({ example: 'DOI_TAC_TA' })
  @Transform(({ value }) =>
    typeof value === 'string' && value.trim().length > 0
      ? value.trim().toUpperCase()
      : undefined,
  )
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Z0-9_-]+$/, {
    message:
      'Mã KPI chỉ gồm chữ in hoa không dấu, số, gạch dưới hoặc gạch ngang',
  })
  code?: string;

  @ApiProperty({ example: 'ĐỐI TÁC TA' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @IsString()
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;

  @ApiProperty({ enum: KpiMetricCategory, default: KpiMetricCategory.ACTIVITY })
  @IsEnum(KpiMetricCategory)
  category: KpiMetricCategory;

  @ApiProperty({ example: 'đối tác' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @IsString()
  @MaxLength(40)
  unitLabel: string;

  @ApiProperty({ enum: KpiValueFormat, default: KpiValueFormat.COUNT })
  @IsEnum(KpiValueFormat)
  valueFormat: KpiValueFormat;

  @ApiProperty({ enum: KpiCalculationMode, default: KpiCalculationMode.MANUAL })
  @IsEnum(KpiCalculationMode)
  calculationMode: KpiCalculationMode;

  @ApiPropertyOptional({ enum: KpiCrmFormula })
  @IsOptional()
  @IsEnum(KpiCrmFormula)
  systemFormulaKey?: KpiCrmFormula;

  @ApiPropertyOptional({ type: KpiScopeFiltersDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => KpiScopeFiltersDto)
  scopeFilters?: KpiScopeFiltersDto | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateKpiMetricDto extends PartialType(
  OmitType(CreateKpiMetricDto, ['code'] as const),
) {}
