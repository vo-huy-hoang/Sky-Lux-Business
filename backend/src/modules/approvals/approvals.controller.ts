import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApprovalsService } from './approvals.service';
import {
  CurrentUser,
  type CurrentUserPayload,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { WorkflowListQueryDto } from './dto/workflow-list-query.dto';

@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvalsService: ApprovalsService) {}

  @Get()
  @RequirePermissions('approval.view')
  findAll(
    @CurrentUser() user: CurrentUserPayload,
    @Query() query: WorkflowListQueryDto,
  ) {
    return this.approvalsService.findAll(user, query);
  }

  @Get(':id')
  @RequirePermissions('approval.view')
  findOne(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.approvalsService.findOne(user, id);
  }
}
