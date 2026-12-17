import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import {
  TenantScopedRepositoryType,
  createTenantScopedRepository,
} from '../../common/tenant';
import { StorageService, UploadFileOptions } from '../../shared/storage/storage.service';
import {
  ATTACHMENT_UPLOAD_LIMITS,
  AttachmentEntityType,
  AttachmentSummary,
  AttachmentTargetRef,
  SignedAttachmentDownloadResult,
} from './attachments.constants';
import { Attachment } from './entities/attachment.entity';

const SIGNED_DOWNLOAD_TTL_SECONDS = 600;

@Injectable()
export class AttachmentsService {
  static readonly UPLOAD_LIMITS = ATTACHMENT_UPLOAD_LIMITS;

  private readonly logger = new Logger(AttachmentsService.name);
  private readonly attachmentRepository: TenantScopedRepositoryType<Attachment>;

  constructor(
    @InjectRepository(Attachment)
    rawAttachmentRepository: Repository<Attachment>,
    private readonly storageService: StorageService,
    @Optional()
    private readonly dataSource?: DataSource,
  ) {
    this.attachmentRepository = createTenantScopedRepository(
      rawAttachmentRepository,
    );
  }

  /**
   * Validate, store, and persist a batch of report/document attachments.
   * Rolls back any already-uploaded storage keys best-effort if upload or DB save fails.
   */
  async attachFiles(
    organizationId: string,
    actorUserId: string | null,
    entityType: AttachmentEntityType,
    entityId: string,
    files: UploadFileOptions[],
  ): Promise<AttachmentSummary[]> {
    if (!files || files.length === 0) {
      return [];
    }

    const safeOrgId = this.sanitizePathSegment(organizationId, 'organizationId');
    const safeType = this.sanitizePathSegment(entityType, 'entityType');
    const safeEntityId = this.sanitizePathSegment(entityId, 'entityId');

    const maxTotalMb = Math.round(
      ATTACHMENT_UPLOAD_LIMITS.maxTotalBytes / (1024 * 1024),
    );

    const existingAttachments = await this.attachmentRepository.find({
      where: {
        organizationId,
        entityType: String(entityType),
        entityId: String(entityId),
      },
      select: { id: true, fileSize: true },
    });
    const existingCount = existingAttachments.length;
    const existingBytes = existingAttachments.reduce(
      (sum, row) => sum + Number(row.fileSize || 0),
      0,
    );

    if (existingCount + files.length > ATTACHMENT_UPLOAD_LIMITS.maxFiles) {
      throw new BadRequestException(
        `Mỗi hồ sơ/công việc chỉ được đính kèm tối đa ${ATTACHMENT_UPLOAD_LIMITS.maxFiles} tệp`,
      );
    }

    let batchBytes = 0;
    files.forEach((file) => {
      this.storageService.validateUpload(file, 'attachment');
      const actualBufferSize = file.buffer.length;
      const declaredSize = Number(file.size || 0);
      const checkedSize = Math.max(declaredSize, actualBufferSize);
      batchBytes += checkedSize;
      if (existingBytes + batchBytes > ATTACHMENT_UPLOAD_LIMITS.maxTotalBytes) {
        throw new BadRequestException(
          `Tổng dung lượng tệp đính kèm không được vượt quá ${maxTotalMb} MB`,
        );
      }
    });

    const keyPrefix = `${safeOrgId}/attachments/${safeType}/${safeEntityId}`;
    const uploadedKeys: string[] = [];
    try {
      const entities: Attachment[] = [];
      for (const file of files) {
        const stored = await this.storageService.storeValidatedUpload({
          file,
          policy: 'attachment',
          keyPrefix,
        });
        uploadedKeys.push(stored.objectKey);

        entities.push(
          this.attachmentRepository.create({
            organizationId,
            entityType: String(entityType),
            entityId: String(entityId),
            originalName: stored.originalName,
            objectKey: stored.objectKey,
            mimeType: stored.mimeType,
            fileSize: stored.fileSize,
            uploadedBy: actorUserId ?? null,
          }),
        );
      }

      const persistBatch = async (
        repo: Repository<Attachment>,
      ): Promise<Attachment[]> => {
        const currentRows = await repo.find({
          where: {
            organizationId,
            entityType: String(entityType),
            entityId: String(entityId),
          },
          select: { id: true, fileSize: true },
        });
        const currentCount = currentRows.length;
        const currentBytes = currentRows.reduce(
          (sum, row) => sum + Number(row.fileSize || 0),
          0,
        );
        if (currentCount + entities.length > ATTACHMENT_UPLOAD_LIMITS.maxFiles) {
          throw new BadRequestException(
            `Mỗi hồ sơ/công việc chỉ được đính kèm tối đa ${ATTACHMENT_UPLOAD_LIMITS.maxFiles} tệp`,
          );
        }
        const persistedBatchBytes = entities.reduce(
          (sum, row) => sum + Number(row.fileSize || 0),
          0,
        );
        if (
          currentBytes + persistedBatchBytes >
          ATTACHMENT_UPLOAD_LIMITS.maxTotalBytes
        ) {
          throw new BadRequestException(
            `Tổng dung lượng tệp đính kèm không được vượt quá ${maxTotalMb} MB`,
          );
        }
        return repo.save(entities);
      };

      const saved =
        typeof this.dataSource?.transaction === 'function'
          ? await this.dataSource.transaction(async (manager) => {
              if (typeof manager.query === 'function') {
                await manager.query(
                  'SELECT pg_advisory_xact_lock(hashtext($1))',
                  [`attachments:${organizationId}:${entityType}:${entityId}`],
                );
              }
              return persistBatch(
                createTenantScopedRepository(manager.getRepository(Attachment)),
              );
            })
          : await persistBatch(this.attachmentRepository);
      return saved.map((row) => this.toSummary(row));
    } catch (error) {
      await this.deleteKeysBestEffort(uploadedKeys);
      throw error;
    }
  }

  async findByEntities(
    organizationId: string,
    entityType: AttachmentEntityType,
    entityIds: string[],
  ): Promise<Map<string, AttachmentSummary[]>> {
    const result = new Map<string, AttachmentSummary[]>();
    const uniqueIds = Array.from(
      new Set((entityIds || []).map((id) => String(id || '').trim()).filter(Boolean)),
    );
    if (uniqueIds.length === 0) {
      return result;
    }

    const rows = await this.attachmentRepository.find({
      where: {
        organizationId,
        entityType: String(entityType),
        entityId: In(uniqueIds),
      },
      order: { createdAt: 'ASC' },
    });

    for (const row of rows) {
      const list = result.get(row.entityId) ?? [];
      list.push(this.toSummary(row));
      result.set(row.entityId, list);
    }

    return result;
  }

  async mintSignedDownloadUrl(
    organizationId: string,
    attachmentId: string,
    allowedTargets?: AttachmentTargetRef[],
  ): Promise<SignedAttachmentDownloadResult> {
    const attachment = await this.findScopedAttachment(
      organizationId,
      attachmentId,
      allowedTargets,
    );
    const downloadUrl = await this.storageService.getSignedDownloadUrl(
      attachment.objectKey,
      attachment.originalName,
      SIGNED_DOWNLOAD_TTL_SECONDS,
      organizationId,
    );

    return {
      downloadUrl,
      expiresIn: SIGNED_DOWNLOAD_TTL_SECONDS,
      fileName: attachment.originalName,
      mimeType: attachment.mimeType,
    };
  }

  async softDeleteAttachment(
    organizationId: string,
    attachmentId: string,
    expectedTarget?: AttachmentTargetRef,
  ): Promise<void> {
    const attachment = await this.findScopedAttachment(
      organizationId,
      attachmentId,
      expectedTarget ? [expectedTarget] : undefined,
    );

    await this.attachmentRepository.softDelete({
      id: attachment.id,
      organizationId,
    });
  }

  async softDeleteByEntity(
    organizationId: string,
    entityType: AttachmentEntityType,
    entityId: string,
  ): Promise<void> {
    await this.attachmentRepository.softDelete({
      organizationId,
      entityType: String(entityType),
      entityId: String(entityId),
    });
  }

  /**
   * Roll back newly created attachments when the parent DB write fails:
   * soft-deletes attachment rows and removes uploaded storage objects best-effort.
   */
  async rollbackEntityAttachments(
    organizationId: string,
    entityType: AttachmentEntityType,
    entityId: string,
  ): Promise<void> {
    const rows = await this.attachmentRepository.find({
      where: {
        organizationId,
        entityType: String(entityType),
        entityId: String(entityId),
      },
    });
    if (rows.length === 0) {
      return;
    }

    await this.softDeleteByEntity(organizationId, entityType, entityId);
    await this.deleteKeysBestEffort(rows.map((row) => row.objectKey));
  }

  /**
   * Roll back specific attachment IDs created during an atomic parent mutation
   * (e.g., completing a Task that already had prior attachments).
   */
  async rollbackAttachmentsByIds(
    organizationId: string,
    attachmentIds: string[],
  ): Promise<void> {
    const uniqueIds = Array.from(
      new Set((attachmentIds || []).map((id) => String(id || '').trim()).filter(Boolean)),
    );
    if (uniqueIds.length === 0) {
      return;
    }

    const rows = await this.attachmentRepository.find({
      where: { organizationId, id: In(uniqueIds) },
    });
    if (rows.length === 0) {
      return;
    }

    await this.attachmentRepository.softDelete({
      organizationId,
      id: In(uniqueIds),
    });
    await this.deleteKeysBestEffort(rows.map((row) => row.objectKey));
  }

  private async findScopedAttachment(
    organizationId: string,
    attachmentId: string,
    allowedTargets?: AttachmentTargetRef[],
  ): Promise<Attachment> {
    const attachment = await this.attachmentRepository.findOne({
      where: { id: attachmentId, organizationId },
    });
    if (!attachment) {
      throw new NotFoundException('Không tìm thấy tệp đính kèm');
    }

    if (allowedTargets !== undefined) {
      const matched = allowedTargets.some(
        (target) =>
          String(target.entityType) === attachment.entityType &&
          String(target.entityId) === attachment.entityId,
      );
      if (!matched) {
        throw new NotFoundException('Không tìm thấy tệp đính kèm');
      }
    }

    return attachment;
  }

  private toSummary(row: Attachment): AttachmentSummary {
    return {
      id: row.id,
      entityType: row.entityType,
      entityId: row.entityId,
      originalName: row.originalName,
      mimeType: row.mimeType,
      fileSize: Number(row.fileSize),
      uploadedBy: row.uploadedBy ?? null,
      createdAt: row.createdAt,
    };
  }

  private sanitizePathSegment(value: string, label: string): string {
    const trimmed = String(value || '').trim();
    const cleaned = trimmed.replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!cleaned || cleaned === '.' || cleaned === '..' || cleaned.includes('..')) {
      throw new BadRequestException(`Tham số ${label} không hợp lệ cho tệp đính kèm`);
    }
    return cleaned;
  }

  private async deleteKeysBestEffort(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    await Promise.allSettled(
      keys.map(async (key) => {
        try {
          await this.storageService.deleteFile(key);
        } catch (err) {
          this.logger.warn(
            `Failed best-effort cleanup of attachment objectKey=${key}: ${(err as Error).message}`,
          );
        }
      }),
    );
  }
}
