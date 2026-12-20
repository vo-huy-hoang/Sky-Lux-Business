import { IsOptional, IsEnum, IsUUID, Matches } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { DossierStatus } from '../../../common/enums';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class QueryArchivedDossierDto extends PaginationQueryDto {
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
    description: 'Lọc theo trạng thái hồ sơ trước khi xóa',
    enum: DossierStatus,
  })
  @IsEnum(DossierStatus, { message: 'Trạng thái không hợp lệ' })
  @IsOptional()
  status?: DossierStatus;

  @ApiPropertyOptional({
    description: 'Lọc theo nhân viên Sales phụ trách',
  })
  @IsUUID('4', { message: 'ID Sales phải là UUID' })
  @IsOptional()
  salesUserId?: string;
}
