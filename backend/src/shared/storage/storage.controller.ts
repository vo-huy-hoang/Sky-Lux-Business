import {
  Controller,
  ForbiddenException,
  Get,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import {
  sanitizeContentDispositionFilename,
  sanitizeFileName,
} from '../../common/utils/filename.util';
import { StorageService } from './storage.service';

@ApiTags('Files')
@ApiBearerAuth('JWT-auth')
@Controller('files')
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Get('download')
  @ApiOperation({ summary: 'Tải tài liệu hoặc tệp qua signed token nội bộ' })
  async downloadByToken(
    @CurrentUser() user: CurrentUserPayload,
    @Query('token') token: string,
    @Query('inline') inline: string | undefined,
    @Res() res: Response,
  ) {
    const verified = await this.storageService.verifyDownloadToken(token);

    if (
      verified.organizationId &&
      verified.organizationId !== user.organizationId
    ) {
      throw new ForbiddenException(
        'Bạn không có quyền truy cập tệp của tổ chức khác',
      );
    }

    this.assertObjectKeyBelongsToOrganization(
      verified.objectKey,
      user.organizationId,
    );

    if (this.storageService.isCloudinaryEnabled()) {
      const signedUrl = await this.storageService.getSignedDownloadUrl(
        verified.objectKey,
        verified.filename,
        300,
        user.organizationId,
      );
      return res.redirect(302, signedUrl);
    }

    const fileMeta = this.storageService.getLocalFileMetadata(
      verified.objectKey,
    );
    const safeDownloadName = sanitizeFileName(
      verified.filename || fileMeta.fileName,
    );
    const useInline = inline === 'true' && fileMeta.isSafeInline;

    this.sendSafeFileResponse(res, {
      fullPath: fileMeta.fullPath,
      mimeType: fileMeta.mimeType,
      fileName: safeDownloadName,
      disposition: useInline ? 'inline' : 'attachment',
      cacheControl: 'private, no-store',
    });
  }

  private assertObjectKeyBelongsToOrganization(
    objectKey: string,
    organizationId: string,
  ): void {
    const parts = objectKey.split('/');
    const scopedOrgId =
      parts[0] === 'organizations' ? parts[1] : parts[0];
    if (!scopedOrgId || scopedOrgId !== organizationId) {
      throw new ForbiddenException(
        'Bạn không có quyền truy cập tệp của tổ chức khác',
      );
    }
  }

  private sendSafeFileResponse(
    res: Response,
    options: {
      fullPath: string;
      mimeType: string;
      fileName: string;
      disposition: 'inline' | 'attachment';
      cacheControl: string;
    },
  ): void {
    const safeHeaderName = sanitizeContentDispositionFilename(options.fileName);
    const encodedName = encodeURIComponent(safeHeaderName);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', options.cacheControl);
    res.setHeader('Content-Type', options.mimeType);
    res.setHeader(
      'Content-Disposition',
      `${options.disposition}; filename="${safeHeaderName}"; filename*=UTF-8''${encodedName}`,
    );
    res.sendFile(options.fullPath);
  }
}

