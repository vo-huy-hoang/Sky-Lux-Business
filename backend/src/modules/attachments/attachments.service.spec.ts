import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Repository } from 'typeorm';
import { TenantContext } from '../../common/tenant';
import { StorageService } from '../../shared/storage/storage.service';
import {
  ATTACHMENT_ENTITY_TYPES,
  ATTACHMENT_UPLOAD_LIMITS,
} from './attachments.constants';
import { AttachmentsService } from './attachments.service';
import { Attachment } from './entities/attachment.entity';

class InMemoryAttachmentRepository {
  public items: Attachment[] = [];
  public failNextSave = false;
  private idSeq = 1;

  create(partial: Partial<Attachment>): Attachment {
    return {
      id: `att-${this.idSeq++}`,
      createdAt: new Date('2026-12-14T00:00:00.000Z'),
      updatedAt: new Date('2026-12-14T00:00:00.000Z'),
      deletedAt: undefined,
      ...partial,
    } as Attachment;
  }

  async save(input: Attachment | Attachment[]): Promise<any> {
    if (this.failNextSave) {
      this.failNextSave = false;
      throw new Error('Simulated DB persistence failure');
    }
    if (Array.isArray(input)) {
      const saved = input.map((row) => {
        const entity = row.id ? row : this.create(row);
        this.items.push(entity);
        return entity;
      });
      return saved;
    }
    const entity = input.id ? input : this.create(input);
    this.items.push(entity);
    return entity;
  }

  async find(options?: any): Promise<Attachment[]> {
    const clauses = Array.isArray(options?.where)
      ? options.where
      : options?.where
        ? [options.where]
        : [{}];

    return this.items.filter((row) => {
      if (row.deletedAt) return false;
      return clauses.some((clause: Record<string, any>) =>
        Object.entries(clause).every(([key, expected]) => {
          if (expected && typeof expected === 'object' && '_type' in expected) {
            if (expected._type === 'in' && Array.isArray(expected._value)) {
              return expected._value.includes((row as any)[key]);
            }
          }
          return (row as any)[key] === expected;
        }),
      );
    });
  }

  async findOne(options?: any): Promise<Attachment | null> {
    const rows = await this.find(options);
    return rows[0] ?? null;
  }

  async softDelete(criteria: Record<string, any>): Promise<{ affected: number }> {
    let affected = 0;
    const now = new Date();
    for (const row of this.items) {
      if (row.deletedAt) continue;
      const matches = Object.entries(criteria).every(
        ([k, v]) => (row as any)[k] === v,
      );
      if (matches) {
        row.deletedAt = now;
        affected++;
      }
    }
    return { affected };
  }
}

describe('AttachmentsService (Ticket 01)', () => {
  const orgA = '11111111-1111-1111-1111-111111111111';
  const orgB = '22222222-2222-2222-2222-222222222222';
  const userA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

  const validPdfBuffer = Buffer.from('%PDF-1.4\n%Sample report payload');
  const validOle2Buffer = Buffer.from([
    0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x01, 0x02,
  ]);
  const validZipBuffer = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);

  let tempUploadDir: string;
  let storageService: StorageService;
  let mockRepo: InMemoryAttachmentRepository;
  let service: AttachmentsService;

  beforeEach(() => {
    tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skylux-att-'));
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'storage.uploadDir') return tempUploadDir;
        if (key === 'JWT_SECRET' || key === 'app.jwtSecret') {
          return 'test-jwt-secret-key-at-least-16-chars';
        }
        return undefined;
      }),
    } as unknown as ConfigService;

    storageService = new StorageService(configService, new JwtService());
    mockRepo = new InMemoryAttachmentRepository();
    service = new AttachmentsService(
      mockRepo as unknown as Repository<Attachment>,
      storageService,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(tempUploadDir, { recursive: true, force: true });
  });

  describe('attachFiles validation, limits & storage rollback', () => {
    it('uploads valid Office/PDF files and persists Attachment metadata with numeric fileSize', async () => {
      const result = await service.attachFiles(
        orgA,
        userA,
        ATTACHMENT_ENTITY_TYPES.KPI_COMPLETION_LOG,
        'log-1',
        [
          {
            buffer: validPdfBuffer,
            originalname: 'bao-cao-thang.pdf',
            mimetype: 'application/pdf',
          },
          {
            buffer: validOle2Buffer,
            originalname: 'slide.ppt',
            mimetype: 'application/vnd.ms-powerpoint',
          },
          {
            buffer: validZipBuffer,
            originalname: 'proposal.pptx',
            mimetype:
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          },
        ],
      );

      expect(result).toHaveLength(3);
      expect(result[0]).toMatchObject({
        entityType: 'KPI_COMPLETION_LOG',
        entityId: 'log-1',
        originalName: 'bao-cao-thang.pdf',
        mimeType: 'application/pdf',
        fileSize: validPdfBuffer.length,
        uploadedBy: userA,
      });
      expect(mockRepo.items).toHaveLength(3);
      for (const row of mockRepo.items) {
        expect(fs.existsSync(storageService.resolveSafeLocalPath(row.objectKey))).toBe(
          true,
        );
      }
    });

    it('rejects > 5 files, single file > 10 MB, and cumulative payload > 25 MB before uploading anything', async () => {
      const uploadSpy = jest.spyOn(storageService, 'storeValidatedUpload');

      // > 5 files
      const sixFiles = Array.from({ length: 6 }, (_, i) => ({
        buffer: validPdfBuffer,
        originalname: `doc-${i}.pdf`,
        mimetype: 'application/pdf',
      }));
      await expect(
        service.attachFiles(orgA, userA, 'KPI_COMPLETION_LOG', 'log-1', sixFiles),
      ).rejects.toThrow(BadRequestException);

      // Single file > 10 MB (using declared size or large buffer)
      await expect(
        service.attachFiles(orgA, userA, 'KPI_COMPLETION_LOG', 'log-1', [
          {
            buffer: validPdfBuffer,
            originalname: 'huge.pdf',
            mimetype: 'application/pdf',
            size: ATTACHMENT_UPLOAD_LIMITS.maxFileSizeBytes + 1,
          },
        ]),
      ).rejects.toThrow(BadRequestException);

      // Cumulative > 25 MB across 3 files (each 9 MB <= 10 MB, sum 27 MB > 25 MB)
      const nineMb = 9 * 1024 * 1024;
      await expect(
        service.attachFiles(orgA, userA, 'KPI_COMPLETION_LOG', 'log-1', [
          {
            buffer: validPdfBuffer,
            originalname: 'a.pdf',
            mimetype: 'application/pdf',
            size: nineMb,
          },
          {
            buffer: validPdfBuffer,
            originalname: 'b.pdf',
            mimetype: 'application/pdf',
            size: nineMb,
          },
          {
            buffer: validPdfBuffer,
            originalname: 'c.pdf',
            mimetype: 'application/pdf',
            size: nineMb,
          },
        ]),
      ).rejects.toThrow(BadRequestException);

      // Spoofed file in position 2 aborts whole batch before uploading file 1
      await expect(
        service.attachFiles(orgA, userA, 'KPI_COMPLETION_LOG', 'log-1', [
          {
            buffer: validPdfBuffer,
            originalname: 'valid.pdf',
            mimetype: 'application/pdf',
          },
          {
            buffer: Buffer.from('<svg onload="alert(1)"/>'),
            originalname: 'xss.svg',
            mimetype: 'image/svg+xml',
          },
        ]),
      ).rejects.toThrow(BadRequestException);

      expect(uploadSpy).not.toHaveBeenCalled();
    });

    it('enforces cumulative per-entity file count and byte caps across sequential uploads and reclaims quota after soft delete', async () => {
      // Upload 4 small files onto task-quota-1
      const fourFiles = Array.from({ length: 4 }, (_, i) => ({
        buffer: validPdfBuffer,
        originalname: `f-${i}.pdf`,
        mimetype: 'application/pdf',
      }));
      const batch1 = await service.attachFiles(orgA, userA, 'TASK', 'task-quota-1', fourFiles);
      expect(batch1).toHaveLength(4);

      const uploadSpy = jest.spyOn(storageService, 'storeValidatedUpload');
      // Attempting 2 more files exceeds cumulative cap of 5 (4 + 2 = 6) before uploading
      await expect(
        service.attachFiles(orgA, userA, 'TASK', 'task-quota-1', [
          { buffer: validPdfBuffer, originalname: 'f-4.pdf', mimetype: 'application/pdf' },
          { buffer: validPdfBuffer, originalname: 'f-5.pdf', mimetype: 'application/pdf' },
        ]),
      ).rejects.toThrow(BadRequestException);
      expect(uploadSpy).not.toHaveBeenCalled();

      // Deleting one frees a slot (3 active remaining), so 2 files now succeed
      await service.softDeleteAttachment(orgA, batch1[0].id, {
        entityType: 'TASK',
        entityId: 'task-quota-1',
      });
      const batch2 = await service.attachFiles(orgA, userA, 'TASK', 'task-quota-1', [
        { buffer: validPdfBuffer, originalname: 'f-4.pdf', mimetype: 'application/pdf' },
        { buffer: validPdfBuffer, originalname: 'f-5.pdf', mimetype: 'application/pdf' },
      ]);
      expect(batch2).toHaveLength(2);

      // Cumulative byte cap (25 MB) across separate requests on task-quota-2
      const nineMb = 9 * 1024 * 1024;
      const nineMbPdfBuffer = Buffer.concat([
        validPdfBuffer,
        Buffer.alloc(nineMb - validPdfBuffer.length),
      ]);
      await service.attachFiles(orgA, userA, 'TASK', 'task-quota-2', [
        { buffer: nineMbPdfBuffer, originalname: 'big-1.pdf', mimetype: 'application/pdf', size: nineMb },
        { buffer: nineMbPdfBuffer, originalname: 'big-2.pdf', mimetype: 'application/pdf', size: nineMb },
      ]); // 18 MB stored
      uploadSpy.mockClear();
      await expect(
        service.attachFiles(orgA, userA, 'TASK', 'task-quota-2', [
          { buffer: validPdfBuffer, originalname: 'big-3.pdf', mimetype: 'application/pdf', size: nineMb },
        ]),
      ).rejects.toThrow(BadRequestException); // 18 + 9 = 27 MB > 25 MB
      expect(uploadSpy).not.toHaveBeenCalled();
    });

    it('rolls back uploaded storage objects best-effort when DB save fails', async () => {
      const uploadSpy = jest.spyOn(storageService, 'storeValidatedUpload');
      const deleteSpy = jest.spyOn(storageService, 'deleteFile');
      mockRepo.failNextSave = true;

      await expect(
        service.attachFiles(orgA, userA, 'TASK', 'task-1', [
          {
            buffer: validPdfBuffer,
            originalname: 'brief.pdf',
            mimetype: 'application/pdf',
          },
          {
            buffer: validZipBuffer,
            originalname: 'deck.pptx',
            mimetype:
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          },
        ]),
      ).rejects.toThrow('Simulated DB persistence failure');

      expect(uploadSpy).toHaveBeenCalledTimes(2);
      expect(deleteSpy).toHaveBeenCalledTimes(2);
      expect(mockRepo.items).toHaveLength(0);
      const uploadedKeys = deleteSpy.mock.calls.map((call) => call[0]);
      for (const key of uploadedKeys) {
        expect(fs.existsSync(storageService.resolveSafeLocalPath(key))).toBe(false);
      }
    });

    it('cleans up previously uploaded storage objects when a later file in the batch fails to upload', async () => {
      const originalUpload = storageService.storeValidatedUpload.bind(storageService);
      let callCount = 0;
      jest
        .spyOn(storageService, 'storeValidatedUpload')
        .mockImplementation(async (params) => {
          callCount += 1;
          if (callCount === 2) {
            throw new Error('Transient storage error');
          }
          return originalUpload(params);
        });
      const deleteSpy = jest.spyOn(storageService, 'deleteFile');

      await expect(
        service.attachFiles(orgA, userA, 'TASK', 'task-2', [
          {
            buffer: validPdfBuffer,
            originalname: 'first.pdf',
            mimetype: 'application/pdf',
          },
          {
            buffer: validZipBuffer,
            originalname: 'second.pptx',
            mimetype:
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          },
        ]),
      ).rejects.toThrow('Transient storage error');

      expect(deleteSpy).toHaveBeenCalledTimes(1);
      expect(mockRepo.items).toHaveLength(0);
    });
  });

  describe('findByEntities batch lookup & tenant isolation', () => {
    it('loads attachments across multiple entity IDs in one batched query', async () => {
      await service.attachFiles(orgA, userA, 'KPI_COMPLETION_LOG', 'log-1', [
        {
          buffer: validPdfBuffer,
          originalname: 'log1-a.pdf',
          mimetype: 'application/pdf',
        },
        {
          buffer: validZipBuffer,
          originalname: 'log1-b.docx',
          mimetype:
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        },
      ]);
      await service.attachFiles(orgA, userA, 'KPI_COMPLETION_LOG', 'log-2', [
        {
          buffer: validOle2Buffer,
          originalname: 'log2.doc',
          mimetype: 'application/msword',
        },
      ]);
      await service.attachFiles(orgB, userA, 'KPI_COMPLETION_LOG', 'log-1', [
        {
          buffer: validPdfBuffer,
          originalname: 'other-org.pdf',
          mimetype: 'application/pdf',
        },
      ]);

      const findSpy = jest.spyOn(mockRepo, 'find');
      const grouped = await service.findByEntities(
        orgA,
        'KPI_COMPLETION_LOG',
        ['log-1', 'log-2', 'log-1', 'missing-log'],
      );

      expect(findSpy).toHaveBeenCalledTimes(1);
      expect(grouped.get('log-1')?.map((a) => a.originalName)).toEqual([
        'log1-a.pdf',
        'log1-b.docx',
      ]);
      expect(grouped.get('log-2')?.map((a) => a.originalName)).toEqual([
        'log2.doc',
      ]);
      expect(grouped.get('missing-log')).toBeUndefined();

      const emptyMap = await service.findByEntities(
        orgA,
        'KPI_COMPLETION_LOG',
        [],
      );
      expect(emptyMap.size).toBe(0);
      expect(findSpy).toHaveBeenCalledTimes(1);
    });

    it('blocks cross-tenant queries and mutations via TenantScopedRepository under TenantContext', async () => {
      await service.attachFiles(orgB, userA, 'TASK', 'task-b', [
        {
          buffer: validPdfBuffer,
          originalname: 'orgb.pdf',
          mimetype: 'application/pdf',
        },
      ]);
      const orgBAttachmentId = mockRepo.items[0].id;

      await TenantContext.run(
        { organizationId: orgA, userId: userA, roles: ['SALES'] },
        async () => {
          await expect(
            service.findByEntities(orgB, 'TASK', ['task-b']),
          ).rejects.toThrow(ForbiddenException);

          await expect(
            service.mintSignedDownloadUrl(orgB, orgBAttachmentId),
          ).rejects.toThrow(ForbiddenException);

          await expect(
            service.attachFiles(orgB, userA, 'TASK', 'task-b', [
              {
                buffer: validPdfBuffer,
                originalname: 'inject.pdf',
                mimetype: 'application/pdf',
              },
            ]),
          ).rejects.toThrow(ForbiddenException);

          await expect(
            service.softDeleteAttachment(orgB, orgBAttachmentId),
          ).rejects.toThrow(ForbiddenException);

          await expect(
            service.softDeleteByEntity(orgB, 'TASK', 'task-b'),
          ).rejects.toThrow(ForbiddenException);
        },
      );
    });
  });

  describe('mintSignedDownloadUrl & soft deletion', () => {
    it('mints signed URL when allowedTargets matches and rejects target mismatches', async () => {
      const [created] = await service.attachFiles(
        orgA,
        userA,
        'TASK',
        'task-1',
        [
          {
            buffer: validPdfBuffer,
            originalname: 'report.pdf',
            mimetype: 'application/pdf',
          },
        ],
      );

      const signed = await service.mintSignedDownloadUrl(
        orgA,
        created.id,
        [{ entityType: 'TASK', entityId: 'task-1' }],
      );
      expect(signed.downloadUrl).toMatch(/^\/api\/files\/download\?token=/);
      expect(signed.expiresIn).toBe(600);
      expect(signed.fileName).toBe('report.pdf');
      expect(signed.mimeType).toBe('application/pdf');

      // Mismatched entityId / entityType / empty allowedTargets / wrong org
      await expect(
        service.mintSignedDownloadUrl(orgA, created.id, [
          { entityType: 'TASK', entityId: 'task-other' },
        ]),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.mintSignedDownloadUrl(orgA, created.id, [
          { entityType: 'KPI_COMPLETION_LOG', entityId: 'task-1' },
        ]),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.mintSignedDownloadUrl(orgA, created.id, []),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.mintSignedDownloadUrl(orgB, created.id),
      ).rejects.toThrow(NotFoundException);
    });

    it('soft-deletes single attachment and cleans up by entity', async () => {
      const [att1, att2] = await service.attachFiles(
        orgA,
        userA,
        'TASK',
        'task-9',
        [
          {
            buffer: validPdfBuffer,
            originalname: 'first.pdf',
            mimetype: 'application/pdf',
          },
          {
            buffer: validZipBuffer,
            originalname: 'second.pptx',
            mimetype:
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          },
        ],
      );

      // Mismatched expectedTarget throws NotFoundException and preserves row
      await expect(
        service.softDeleteAttachment(orgA, att1.id, {
          entityType: 'TASK',
          entityId: 'wrong-task',
        }),
      ).rejects.toThrow(NotFoundException);

      await service.softDeleteAttachment(orgA, att1.id, {
        entityType: 'TASK',
        entityId: 'task-9',
      });
      await expect(service.mintSignedDownloadUrl(orgA, att1.id)).rejects.toThrow(
        NotFoundException,
      );

      const remaining = await service.findByEntities(orgA, 'TASK', ['task-9']);
      expect(remaining.get('task-9')?.map((item) => item.id)).toEqual([att2.id]);

      await service.softDeleteByEntity(orgA, 'TASK', 'task-9');
      const afterEntityDelete = await service.findByEntities(orgA, 'TASK', [
        'task-9',
      ]);
      expect(afterEntityDelete.get('task-9')).toBeUndefined();
    });
  });
});
