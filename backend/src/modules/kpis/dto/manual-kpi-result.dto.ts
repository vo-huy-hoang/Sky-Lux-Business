import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsNumber, IsOptional, Min } from 'class-validator';

export class UpdateManualKpiActualDto {
  @ApiPropertyOptional({
    description: 'Đặt trực tiếp giá trị thực tế mới (>= 0)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  actualValue?: number;

  @ApiPropertyOptional({
    description: 'Cộng dồn nhanh vào giá trị thực tế hiện tại',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  incrementBy?: number;
}

export class ToggleKpiResultLockDto {
  @ApiProperty({ description: 'true để khóa kỳ KPI, false để mở khóa' })
  @IsBoolean()
  isLocked: boolean;
}
