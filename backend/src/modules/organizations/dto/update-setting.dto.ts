import { IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateSettingDto {
  @ApiProperty({ description: 'Giá trị cấu hình mới' })
  @IsNotEmpty({ message: 'Giá trị cấu hình không được để trống' })
  value: any;
}
