import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { CustomerType, DossierStatus } from '../../../common/enums';

export class KpiScopeFiltersDto {
  @ApiPropertyOptional({ enum: CustomerType, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(CustomerType, { each: true })
  customerTypes?: CustomerType[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  businessLineIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  marketTypeIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  supplierTypeIds?: string[];

  @ApiPropertyOptional({ enum: DossierStatus, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(DossierStatus, { each: true })
  dossierStatuses?: DossierStatus[];
}
