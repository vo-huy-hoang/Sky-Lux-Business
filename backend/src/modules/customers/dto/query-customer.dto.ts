import { IsOptional, IsString, IsEnum, IsIn } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { CustomerType } from '../../../common/enums';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import {
  CUSTOMER_TYPE_GROUPS,
  type CustomerTypeGroup,
} from '../customer-classification';

export class QueryCustomerDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Lọc theo loại khách hàng (Cá nhân, Công ty, Tổ chức)',
    enum: CustomerType,
  })
  @IsEnum(CustomerType, { message: 'Loại khách hàng không hợp lệ' })
  @IsOptional()
  customerType?: CustomerType;

  @ApiPropertyOptional({
    description:
      'Lọc theo nhóm loại khách hàng (CORPORATE = Công ty & Tổ chức, INDIVIDUAL = Cá nhân)',
    enum: CUSTOMER_TYPE_GROUPS,
  })
  @IsIn(CUSTOMER_TYPE_GROUPS, { message: 'Nhóm loại khách hàng không hợp lệ' })
  @IsOptional()
  customerTypeGroup?: CustomerTypeGroup;

  @ApiPropertyOptional({
    description: 'Lọc theo trạng thái hoạt động (e.g. ACTIVE, INACTIVE)',
  })
  @IsString()
  @IsOptional()
  status?: string;
}
