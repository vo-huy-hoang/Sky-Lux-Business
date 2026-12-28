import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// eslint-disable-next-line no-control-regex
export const SAFE_INTERNAL_PATH_REGEX = /^\/(?!\/|%2f|%5c)[^\x00-\x1f\\]*$/i;

export class CreateNotificationDto {
  @ApiProperty({ description: 'ID người nhận thông báo' })
  @IsUUID('all', { message: 'userId phải là UUID hợp lệ' })
  @IsNotEmpty({ message: 'userId không được để trống' })
  userId: string;

  @ApiProperty({
    description: 'Tiêu đề thông báo',
    example: 'Hồ sơ đã được phê duyệt',
  })
  @IsString({ message: 'Tiêu đề phải là chuỗi ký tự' })
  @MaxLength(255, { message: 'Tiêu đề không được vượt quá 255 ký tự' })
  @IsNotEmpty({ message: 'Tiêu đề không được để trống' })
  title: string;

  @ApiProperty({ description: 'Nội dung chi tiết thông báo' })
  @IsString({ message: 'Nội dung phải là chuỗi ký tự' })
  @IsNotEmpty({ message: 'Nội dung không được để trống' })
  content: string;

  @ApiPropertyOptional({
    description: 'Loại thông báo (DOSSIER, ESTIMATE, TASK, KPI, PAYMENT, SYSTEM)',
    default: 'SYSTEM',
  })
  @IsString()
  @MaxLength(50, { message: 'Loại thông báo không được vượt quá 50 ký tự' })
  @IsOptional()
  type?: string = 'SYSTEM';

  @ApiPropertyOptional({
    description: 'Đường dẫn liên kết nội bộ khi click thông báo',
    example: '/dossiers/123',
  })
  @IsString()
  @Matches(SAFE_INTERNAL_PATH_REGEX, {
    message: 'linkUrl phải là đường dẫn nội bộ hợp lệ bắt đầu bằng /',
  })
  @IsOptional()
  linkUrl?: string;

  @ApiPropertyOptional({ description: 'Dữ liệu metadata mở rộng đính kèm' })
  @IsOptional()
  metadata?: Record<string, any>;
}
