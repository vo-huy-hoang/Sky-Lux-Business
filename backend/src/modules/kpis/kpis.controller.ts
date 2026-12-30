import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiConsumes,
} from '@nestjs/swagger';
import {
  ATTACHMENT_UPLOAD_LIMITS,
  createAttachmentMulterOptions,
} from '../attachments/attachments.constants';
import { KpisService, KpiAccessContext } from './kpis.service';
import { QueryMyKpiDto } from './dto/query-my-kpi.dto';
import { QueryKpisDto } from './dto/query-kpis.dto';
import { CreateKpiTargetDto } from './dto/create-kpi-target.dto';
import { UpdateKpiTargetDto } from './dto/update-kpi-target.dto';
import {
  CreateKpiMetricDto,
  QueryKpiMetricsDto,
  UpdateKpiMetricDto,
} from './dto/kpi-metric-definition.dto';
import { QueryKpiEvidenceDto } from './dto/query-kpi-evidence.dto';
import {
  ToggleKpiResultLockDto,
  UpdateManualKpiActualDto,
} from './dto/manual-kpi-result.dto';
import { CompleteKpiTargetDto } from './dto/complete-kpi-target.dto';
import {
  CurrentUser,
  type CurrentUserPayload,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';

@ApiTags('KPIs')
@ApiBearerAuth('JWT-auth')
@Controller('kpis')
export class KpisController {
  constructor(private readonly kpisService: KpisService) {}

  @Get('me')
  @RequirePermissions('kpi.view')
  @ApiOperation({ summary: 'Xem KPI cá nhân của Sales (API-KPI-001)' })
  @ApiResponse({ status: 200, description: 'Lấy KPI cá nhân thành công' })
  findMyKpi(
    @CurrentUser('organizationId') organizationId: string,
    @CurrentUser('id') userId: string,
    @Query() queryDto: QueryMyKpiDto,
  ) {
    return this.kpisService.findMyKpi(organizationId, userId, queryDto);
  }

  @Get()
  @RequirePermissions('kpi.view')
  @ApiOperation({ summary: 'Lấy danh sách KPI (API-KPI-002)' })
  findAllKpis(
    @CurrentUser('organizationId') organizationId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('departmentId') departmentId: string,
    @CurrentUser('roles') roles: string[],
    @CurrentUser('permissions') permissions: string[],
    @Query() queryDto: QueryKpisDto,
  ) {
    return this.kpisService.findAllKpis(organizationId, queryDto, {
      userId,
      departmentId,
      roles,
      permissions,
    });
  }

  @Get('sales')
  @RequirePermissions('kpi.view')
  @ApiOperation({ summary: 'Lấy danh sách KPI của Sales (API-KPI-005)' })
  findSalesKpis(
    @CurrentUser('organizationId') organizationId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('departmentId') departmentId: string,
    @CurrentUser('roles') roles: string[],
    @CurrentUser('permissions') permissions: string[],
    @Query() queryDto: QueryKpisDto,
  ) {
    return this.kpisService.findSalesKpis(organizationId, queryDto, {
      userId,
      departmentId,
      roles,
      permissions,
    });
  }

  private toActorContext(currentUser: CurrentUserPayload): KpiAccessContext {
    return {
      userId: currentUser.id,
      departmentId: currentUser.departmentId,
      fullName: currentUser.fullName,
      roles: currentUser.roles,
      permissions: currentUser.permissions,
    };
  }

  @Get('assignees')
  @RequirePermissions('kpi.view')
  @ApiOperation({ summary: 'Lấy danh sách nhân viên Sales để giao/lọc KPI' })
  findAssignableUsers(@CurrentUser() currentUser: CurrentUserPayload) {
    return this.kpisService.findAssignableUsers(
      currentUser.organizationId,
      this.toActorContext(currentUser),
    );
  }

  @Get('metrics')
  @RequirePermissions('kpi.view')
  @ApiOperation({ summary: 'Lấy danh mục loại KPI của công ty' })
  findMetricDefinitions(
    @CurrentUser() currentUser: CurrentUserPayload,
    @Query() queryDto: QueryKpiMetricsDto,
  ) {
    return this.kpisService.findMetricDefinitions(
      currentUser.organizationId,
      this.toActorContext(currentUser),
      Boolean(queryDto?.includeInactive),
    );
  }

  @Post('metrics')
  @RequirePermissions('kpi.manage')
  @ApiOperation({ summary: 'Tạo loại KPI mới cho công ty' })
  createMetricDefinition(
    @CurrentUser() currentUser: CurrentUserPayload,
    @Body() createDto: CreateKpiMetricDto,
  ) {
    return this.kpisService.createMetricDefinition(
      currentUser.organizationId,
      this.toActorContext(currentUser),
      createDto,
    );
  }

  @Patch('metrics/:id')
  @RequirePermissions('kpi.manage')
  @ApiOperation({ summary: 'Cập nhật loại KPI trong danh mục công ty' })
  updateMetricDefinition(
    @CurrentUser() currentUser: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateKpiMetricDto,
  ) {
    return this.kpisService.updateMetricDefinition(
      currentUser.organizationId,
      id,
      this.toActorContext(currentUser),
      updateDto,
    );
  }

  @Post('targets')
  @RequirePermissions('kpi.manage')
  @ApiOperation({ summary: 'Tạo target KPI mới (API-KPI-003)' })
  createKpiTarget(
    @CurrentUser() currentUser: CurrentUserPayload,
    @Body() createDto: CreateKpiTargetDto,
  ) {
    return this.kpisService.createKpiTarget(
      currentUser.organizationId,
      this.toActorContext(currentUser),
      createDto,
    );
  }

  @Patch('targets/:id')
  @RequirePermissions('kpi.manage')
  @ApiOperation({ summary: 'Cập nhật target KPI (API-KPI-004)' })
  updateKpiTarget(
    @CurrentUser() currentUser: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateKpiTargetDto,
  ) {
    return this.kpisService.updateKpiTarget(
      currentUser.organizationId,
      id,
      updateDto,
      this.toActorContext(currentUser),
    );
  }

  @Get('targets/:id/evidence')
  @RequirePermissions('kpi.view')
  @ApiOperation({
    summary: 'Xem danh sách hồ sơ/khách hàng/đối tác cấu thành KPI',
  })
  getTargetEvidence(
    @CurrentUser() currentUser: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() queryDto: QueryKpiEvidenceDto,
  ) {
    return this.kpisService.getTargetEvidence(
      currentUser.organizationId,
      id,
      this.toActorContext(currentUser),
      queryDto,
    );
  }

  @Patch('results/:targetId/actual')
  @RequirePermissions('kpi.manage')
  @ApiOperation({
    summary: 'Quản lý nhập/cộng nhanh số thực tế cho KPI MANUAL',
  })
  recordManualActual(
    @CurrentUser() currentUser: CurrentUserPayload,
    @Param('targetId', ParseUUIDPipe) targetId: string,
    @Body() dto: UpdateManualKpiActualDto,
  ) {
    return this.kpisService.recordManualActual(
      currentUser.organizationId,
      targetId,
      this.toActorContext(currentUser),
      dto,
    );
  }

  @Patch('results/:targetId/lock')
  @RequirePermissions('kpi.manage')
  @ApiOperation({ summary: 'Khóa hoặc mở khóa kỳ kết quả KPI' })
  toggleResultLock(
    @CurrentUser() currentUser: CurrentUserPayload,
    @Param('targetId', ParseUUIDPipe) targetId: string,
    @Body() dto: ToggleKpiResultLockDto,
  ) {
    return this.kpisService.toggleResultLock(
      currentUser.organizationId,
      targetId,
      this.toActorContext(currentUser),
      dto.isLocked,
    );
  }

  @Get('targets/:id/attachments/:attachmentId/download-url')
  @RequirePermissions('kpi.view')
  @ApiOperation({
    summary: 'Lấy URL tải tệp đính kèm dẫn chứng KPI có chữ ký',
  })
  getAttachmentDownloadUrl(
    @CurrentUser() currentUser: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
  ) {
    return this.kpisService.getAttachmentDownloadUrl(
      currentUser.organizationId,
      id,
      attachmentId,
      this.toActorContext(currentUser),
    );
  }

  @Post('targets/:id/complete')
  @RequirePermissions('kpi.view')
  @UseInterceptors(
    FilesInterceptor(
      'files',
      ATTACHMENT_UPLOAD_LIMITS.maxFiles,
      createAttachmentMulterOptions(),
    ),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({
    summary: 'Bấm hoàn tất KPI dạng TASK_DRIVEN và thông báo CEO/người giao',
  })
  completeKpiTarget(
    @CurrentUser() currentUser: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteKpiTargetDto,
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    return this.kpisService.completeKpiTarget(
      currentUser.organizationId,
      id,
      this.toActorContext(currentUser),
      dto,
      ...(files?.length ? [files] : []),
    );
  }
}
