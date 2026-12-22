import { Controller, Get } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { PermissionsService } from './permissions.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { hasAuthenticSuperAdmin } from '../../common/constants/system-roles';

@ApiTags('Permissions')
@ApiBearerAuth('JWT-auth')
@Roles('CEO_ADMIN', 'SUPER_ADMIN')
@Controller('permissions')
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Get()
  @RequirePermissions('role.manage')
  @ApiOperation({
    summary: 'Lấy danh sách tất cả các quyền hạn hệ thống (API-RBAC-004)',
  })
  @ApiResponse({ status: 200, description: 'Danh sách quyền hạn thành công' })
  findAll(@CurrentUser() user?: CurrentUserPayload) {
    return this.permissionsService.findAll(
      Boolean(user && hasAuthenticSuperAdmin(user)),
    );
  }
}
