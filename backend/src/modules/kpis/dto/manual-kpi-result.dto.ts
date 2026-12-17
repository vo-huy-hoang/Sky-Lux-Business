import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { MAX_KPI_NUMERIC_VALUE } from '../kpi-bounds.constants';

export class UpdateManualKpiActualDto {
  @ApiPropertyOptional({
    description: 'Đặt trực tiếp giá trị thực tế mới (>= 0)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_KPI_NUMERIC_VALUE, {
    message: `Giá trị thực tế không được vượt quá ${MAX_KPI_NUMERIC_VALUE}`,
  })
  actualValue?: number;

  @ApiPropertyOptional({
    description: 'Cộng dồn nhanh vào giá trị thực tế hiện tại',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  @Max(MAX_KPI_NUMERIC_VALUE, {
    message: `Giá trị cộng thêm không được vượt quá ${MAX_KPI_NUMERIC_VALUE}`,
  })
  incrementBy?: number;
}

export class ToggleKpiResultLockDto {
  @ApiProperty({ description: 'true để khóa kỳ KPI, false để mở khóa' })
  @IsBoolean()
  isLocked: boolean;
}
