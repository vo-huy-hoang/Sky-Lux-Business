import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  IsDateString,
} from 'class-validator';
import { PaymentDirection, PaymentMethod } from '../../../common/enums';

export class CreatePaymentDto {
  @ApiProperty({ description: 'Số tiền thanh toán', example: 5000000 })
  @IsNumber()
  @IsPositive({ message: 'Số tiền thanh toán phải lớn hơn 0' })
  @IsNotEmpty({ message: 'Số tiền thanh toán không được để trống' })
  amount: number;

  @ApiPropertyOptional({
    description: 'Ngày thanh toán',
    example: '2026-09-01T10:00:00Z',
  })
  @IsDateString({}, { message: 'Ngày thanh toán không hợp lệ' })
  @IsOptional()
  paidAt?: string;

  @ApiPropertyOptional({
    description: 'Phương thức thanh toán',
    enum: PaymentMethod,
    example: PaymentMethod.BANK_TRANSFER,
  })
  @IsEnum(PaymentMethod, { message: 'Phương thức thanh toán không hợp lệ' })
  @IsOptional()
  method?: string;

  @ApiPropertyOptional({
    description: 'Chiều thanh toán',
    enum: PaymentDirection,
    default: PaymentDirection.CUSTOMER_RECEIPT,
  })
  @IsEnum(PaymentDirection, { message: 'Chiều thanh toán không hợp lệ' })
  @IsOptional()
  paymentDirection?: PaymentDirection;

  @ApiPropertyOptional({
    description: 'Mã giao dịch',
    example: 'FT260901123456',
  })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  referenceCode?: string;

  @ApiPropertyOptional({
    description: 'Ghi chú',
    example: 'Khách hàng thanh toán đợt 1',
  })
  @IsString()
  @IsOptional()
  note?: string;
}
