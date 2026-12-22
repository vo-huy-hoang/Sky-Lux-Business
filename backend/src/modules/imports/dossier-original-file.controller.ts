import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { sanitizeContentDispositionFilename } from '../../common/utils/filename.util';
import { ImportsService } from './imports.service';

@ApiTags('Dossiers')
@ApiBearerAuth('JWT-auth')
@Controller('dossiers')
export class DossierOriginalFileController {
  constructor(private readonly importsService: ImportsService) {}

  @Get(':id/original-file')
  @ApiOperation({ summary: 'Tải tệp Excel gốc đã nhập của hồ sơ' })
  async downloadOriginalFile(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id', ParseUUIDPipe) dossierId: string,
    @Res() response: Response,
  ): Promise<void> {
    const file = await this.importsService.getDossierOriginalFile(
      user,
      dossierId,
    );
    if (!file.buffer?.length) {
      throw new NotFoundException('Tệp Excel gốc đang trống');
    }

    const safeName = sanitizeContentDispositionFilename(
      file.originalName,
      'tep-goc.xlsx',
    );
    const asciiName = safeName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, '_');

    response.setHeader('Content-Type', file.mimeType);
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
    );
    response.setHeader('Cache-Control', 'private, no-store');
    response.status(200).send(file.buffer);
  }
}
