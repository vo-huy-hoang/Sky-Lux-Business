import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MAX_KPI_NUMERIC_VALUE } from '../kpi-bounds.constants';

export class CompleteKpiTargetDto {
  @ApiPropertyOptional({
    description:
      'Bước tăng tiến độ (mặc định +1 hoặc đủ 100% khi mục tiêu = 1)',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === null || value === undefined
      ? undefined
      : Number(value),
  )
  @IsNumber()
  @Min(0.01)
  @Max(MAX_KPI_NUMERIC_VALUE, {
    message: `Bước tăng tiến độ không được vượt quá ${MAX_KPI_NUMERIC_VALUE}`,
  })
  incrementBy?: number;

  @ApiPropertyOptional({
    description: 'Ghi chú ngắn gọn gửi kèm tới CEO/Quản lý',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
