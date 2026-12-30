import {
  Controller,
  Get,
  Patch,
  Put,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  Post,
  Delete,
  ParseUUIDPipe,
  ForbiddenException,
  BadRequestException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { validateUploadFile } from '../../shared/storage/file-validation.util';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { OrganizationsService } from './organizations.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';

import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { UpdateSettingDto } from './dto/update-setting.dto';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { hasAuthenticSuperAdmin } from '../../common/constants/system-roles';

@ApiTags('Organization')
@ApiBearerAuth('JWT-auth')
@Controller('organization')
@RequirePermissions('organization.manage')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get('all')
  @Roles('SUPER_ADMIN')
  @ApiOperation({ summary: 'Lấy danh sách tổ chức để SUPER_ADMIN chọn' })
  findAll(
    @CurrentUser('roles') roles: string[],
    @CurrentUser('isSystem') isSystem?: boolean,
  ) {
    this.assertSuperAdmin(roles, isSystem);
    return this.organizationsService.findAll();
  }

  @Post()
  @Roles('SUPER_ADMIN')
  @ApiOperation({ summary: 'SUPER_ADMIN tạo tổ chức mới' })
  @ApiResponse({ status: 201, description: 'Tạo tổ chức thành công' })
  @ApiResponse({ status: 403, description: 'Chỉ SUPER_ADMIN được phép tạo tổ chức' })
  @ApiResponse({
    status: 409,
    description:
      'Mã doanh nghiệp, mã số thuế, email liên hệ hoặc số điện thoại đã tồn tại',
  })
  create(
    @Body() dto: CreateOrganizationDto,
    @CurrentUser('roles') roles: string[],
    @CurrentUser('isSystem') isSystem?: boolean,
  ) {
    this.assertSuperAdmin(roles, isSystem);
    return this.organizationsService.create(dto);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN')
  @ApiOperation({ summary: 'SUPER_ADMIN cập nhật thông tin doanh nghiệp' })
  updateOrganization(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateOrganizationDto,
    @CurrentUser('roles') roles: string[],
    @CurrentUser('isSystem') isSystem?: boolean,
  ) {
    this.assertSuperAdmin(roles, isSystem);
    return this.organizationsService.updateOrganization(id, updateDto);
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN')
  @ApiOperation({ summary: 'SUPER_ADMIN xóa mềm doanh nghiệp' })
  removeOrganization(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('roles') roles: string[],
    @CurrentUser('isSystem') isSystem?: boolean,
  ) {
    this.assertSuperAdmin(roles, isSystem);
    return this.organizationsService.removeOrganization(id);
  }

  @Get()
  @ApiOperation({ summary: 'Lấy thông tin chi tiết tổ chức (API-ORG-001)' })
  @ApiResponse({ status: 200, description: 'Lấy thông tin thành công' })
  getProfile(@CurrentUser('organizationId') organizationId: string) {
    return this.organizationsService.getProfile(organizationId);
  }

  @Patch()
  @Roles('CEO_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Cập nhật thông tin tổ chức (API-ORG-002)' })
  @ApiResponse({ status: 200, description: 'Cập nhật thành công' })
  updateProfile(
    @CurrentUser('organizationId') organizationId: string,
    @Body() updateDto: UpdateOrganizationDto,
  ) {
    return this.organizationsService.updateProfile(organizationId, updateDto);
  }

  @Post('logo')
  @Roles('CEO_ADMIN', 'SUPER_ADMIN')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024, files: 1 } }))
  async uploadLogo(
    @CurrentUser('organizationId') organizationId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const validated = validateUploadFile(file, 'document');
    if (!['image/png', 'image/jpeg'].includes(validated.mimeType)) {
      throw new BadRequestException('Logo phải là ảnh PNG hoặc JPEG');
    }
    return this.organizationsService.updateProfile(organizationId, {
      logoUrl: `data:${validated.mimeType};base64,${file.buffer.toString('base64')}`,
    });
  }

  // Organization branding (name and custom logo) is readable by authenticated tenant members for PDF exports.
  @Get('branding')
  @RequirePermissions()
  @ApiOperation({ summary: 'Lấy tên và logo tùy chỉnh của tổ chức cho xuất báo cáo' })
  @ApiResponse({ status: 200, description: 'Lấy thông tin nhận diện thành công' })
  getBranding(@CurrentUser('organizationId') organizationId: string) {
    return this.organizationsService.getBranding(organizationId);
  }

  // Financial calculations are visible to authenticated operational roles.
  @Get('financial-tax-settings')
  @RequirePermissions()
  getFinancialTaxSettings(@CurrentUser('organizationId') organizationId: string) {
    return this.organizationsService.getFinancialTaxSettings(organizationId);
  }

  @Get('settings')
  @ApiOperation({ summary: 'Lấy danh sách cấu hình tổ chức (API-ORG-003)' })
  @ApiResponse({ status: 200, description: 'Lấy cấu hình thành công' })
  getSettings(@CurrentUser('organizationId') organizationId: string) {
    return this.organizationsService.getSettings(organizationId);
  }

  @Put('settings/:key')
  @HttpCode(HttpStatus.OK)
  @Roles('CEO_ADMIN', 'SUPER_ADMIN')
  @ApiOperation({ summary: 'Cập nhật cấu hình tổ chức theo key (API-ORG-004)' })
  @ApiResponse({ status: 200, description: 'Cập nhật cấu hình thành công' })
  updateSetting(
    @CurrentUser('organizationId') organizationId: string,
    @Param('key') key: string,
    @Body() updateSettingDto: UpdateSettingDto,
  ) {
    return this.organizationsService.updateSetting(
      organizationId,
      key,
      updateSettingDto.value,
    );
  }

  private assertSuperAdmin(roles: string[] = [], isSystem?: boolean) {
    if (!hasAuthenticSuperAdmin({ roles, isSystem })) {
      throw new ForbiddenException(
        'Chỉ SUPER_ADMIN được phép thực hiện thao tác này',
      );
    }
  }
}
