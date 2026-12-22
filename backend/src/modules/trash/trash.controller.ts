import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Param,
  ParseUUIDPipe,
  PipeTransform,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { QueryTrashDto } from './dto/query-trash.dto';
import {
  TRASH_ENTITY_TYPES,
  type TrashEntityType,
  TrashService,
} from './trash.service';

@Injectable()
export class ParseTrashEntityPipe implements PipeTransform<
  string,
  TrashEntityType
> {
  transform(value: string): TrashEntityType {
    if (!TRASH_ENTITY_TYPES.includes(value as TrashEntityType)) {
      throw new BadRequestException('Nhóm dữ liệu thùng rác không hợp lệ');
    }
    return value as TrashEntityType;
  }
}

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
    @Param('entity', ParseTrashEntityPipe) entity: TrashEntityType,
    @Query() query: QueryTrashDto,
  ) {
    return this.trashService.list(user, entity, query);
  }

  @Post(':entity/:id/restore')
  @ApiOperation({ summary: 'Khôi phục dữ liệu từ thùng rác' })
  restore(
    @CurrentUser() user: CurrentUserPayload,
    @Param('entity', ParseTrashEntityPipe) entity: TrashEntityType,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.trashService.restore(user, entity, id);
  }

  @Post(':entity/restore-all')
  @ApiOperation({
    summary: 'Khôi phục toàn bộ dữ liệu trong một nhóm thùng rác',
  })
  restoreAll(
    @CurrentUser() user: CurrentUserPayload,
    @Param('entity', ParseTrashEntityPipe) entity: TrashEntityType,
    @Query() query: QueryTrashDto,
  ) {
    return this.trashService.restoreAll(user, entity, query.search);
  }
}
