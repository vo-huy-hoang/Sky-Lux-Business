import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateDisplayCodeDto {
  @ApiProperty({
    description: 'Mã hiển thị mới (3-40 ký tự, A-Z, 0-9, -, _)',
    example: '203696-MINH-HUY',
  })
  @IsString({ message: 'Mã hiển thị phải là một chuỗi ký tự' })
  @IsNotEmpty({ message: 'Mã hiển thị không được để trống' })
  @MaxLength(50, { message: 'Mã hiển thị không được vượt quá 50 ký tự' })
  displayCode: string;

  @ApiProperty({
    description: 'Lý do thay đổi mã hiển thị (bắt buộc để lưu vết kiểm toán)',
    example: 'Điều chỉnh theo mã hợp đồng khách hàng yêu cầu',
  })
  @IsString({ message: 'Lý do thay đổi phải là một chuỗi ký tự' })
  @IsNotEmpty({ message: 'Vui lòng nhập lý do thay đổi mã hiển thị' })
  @MaxLength(500, {
    message: 'Lý do thay đổi không được vượt quá 500 ký tự',
  })
  reason: string;

  @ApiPropertyOptional({
    description: 'Phiên bản dữ liệu hiện tại (optimistic locking)',
    example: 1,
  })
  @IsInt({ message: 'version phải là số nguyên dương' })
  @Min(1, { message: 'version phải lớn hơn hoặc bằng 1' })
  @IsOptional()
  version?: number;
}
