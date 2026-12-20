import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { QueryTrashDto } from './dto/query-trash.dto';
import { TrashService } from './trash.service';

@ApiTags('Trash')
@ApiBearerAuth('JWT-auth')
@Controller('trash')
@RequirePermissions('trash.access')
export class TrashController {
  constructor(private readonly trashService: TrashService) {}

  @Get(':entity')
  @ApiOperation({ summary: 'Lấy danh sách dữ liệu đã xóa mềm theo nhóm' })
  list(
    @CurrentUser() user: CurrentUserPayload,
    @Param('entity') entity: string,
    @Query() query: QueryTrashDto,
  ) {
    return this.trashService.list(user, entity, query);
  }

  @Post(':entity/:id/restore')
  @ApiOperation({ summary: 'Khôi phục dữ liệu từ thùng rác' })
  restore(
    @CurrentUser() user: CurrentUserPayload,
    @Param('entity') entity: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.trashService.restore(user, entity, id);
  }
}
