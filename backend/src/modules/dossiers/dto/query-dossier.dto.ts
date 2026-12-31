import {
  IsOptional,
  IsEnum,
  IsArray,
  IsBoolean,
  IsUUID,
  Matches,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { DossierStatus, PriorityLevel } from '../../../common/enums';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class QueryDossierDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Lọc theo trạng thái hồ sơ',
    enum: DossierStatus,
  })
  @IsEnum(DossierStatus, { message: 'Trạng thái không hợp lệ' })
  @IsOptional()
  status?: DossierStatus;

  @ApiPropertyOptional({
    description:
      'Lọc theo danh sách nhiều trạng thái (mảng hoặc chuỗi phân cách dấu phẩy)',
    enum: DossierStatus,
    isArray: true,
  })
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    const rawList = Array.isArray(value)
      ? value
      : String(value)
          .split(',')
          .map((item) => item.trim());
    const normalized = rawList
      .map((item) => String(item).trim().toUpperCase())
      .filter(Boolean);
    return normalized.length > 0 ? Array.from(new Set(normalized)) : undefined;
  })
  @IsArray({ message: 'Danh sách trạng thái không hợp lệ' })
  @IsEnum(DossierStatus, {
    each: true,
    message: 'Có trạng thái không hợp lệ trong danh sách',
  })
  @IsOptional()
  statuses?: DossierStatus[];

  @ApiPropertyOptional({
    description: 'Ngày đi từ (YYYY-MM-DD), lọc theo ngày khởi hành của hồ sơ',
  })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'departureDateFrom phải đúng định dạng YYYY-MM-DD',
  })
  @IsOptional()
  departureDateFrom?: string;

  @ApiPropertyOptional({
    description: 'Ngày đi đến (YYYY-MM-DD), lọc theo ngày khởi hành của hồ sơ',
  })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'departureDateTo phải đúng định dạng YYYY-MM-DD',
  })
  @IsOptional()
  departureDateTo?: string;

  @ApiPropertyOptional({
    description:
      'Ngày bắt đầu cửa sổ lịch trình (YYYY-MM-DD), lọc các hồ sơ giao với khoảng thời gian',
  })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'scheduleFrom phải đúng định dạng YYYY-MM-DD',
  })
  @IsOptional()
  scheduleFrom?: string;

  @ApiPropertyOptional({
    description:
      'Ngày kết thúc cửa sổ lịch trình (YYYY-MM-DD), lọc các hồ sơ giao với khoảng thời gian',
  })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'scheduleTo phải đúng định dạng YYYY-MM-DD',
  })
  @IsOptional()
  scheduleTo?: string;

  @ApiPropertyOptional({
    description: 'Chỉ lấy các hồ sơ chưa có ngày khởi hành (startDate IS NULL)',
  })
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === '1') return true;
    if (value === 'false' || value === '0') return false;
    return value;
  })
  @IsBoolean({ message: 'unscheduledOnly phải là giá trị boolean' })
  @IsOptional()
  unscheduledOnly?: boolean;

  @ApiPropertyOptional({
    description: 'Lọc theo mức độ ưu tiên',
    enum: PriorityLevel,
  })
  @IsEnum(PriorityLevel, { message: 'Mức độ ưu tiên không hợp lệ' })
  @IsOptional()
  priority?: PriorityLevel;

  @ApiPropertyOptional({
    description: 'Lọc theo nhân viên Sales phụ trách',
  })
  @Transform(({ value }) => {
    if (value === undefined || value === null) return undefined;
    const trimmed = String(value).trim();
    return trimmed || undefined;
  })
  @IsUUID('all', { message: 'ID nhân viên Sales phải là định dạng UUID hợp lệ' })
  @IsOptional()
  salesUserId?: string;
}
