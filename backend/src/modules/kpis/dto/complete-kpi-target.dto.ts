import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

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
  incrementBy?: number;

  @ApiPropertyOptional({
    description: 'Ghi chú ngắn gọn gửi kèm tới CEO/Quản lý',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
