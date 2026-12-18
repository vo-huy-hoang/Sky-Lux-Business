import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  buildInitialDisplayCode,
  normalizeDisplayCodeReason,
  validateDisplayCodeFormat,
} from '../../common/utils/display-code.util';
import { DisplayCodeService } from '../audit-logs/display-code.service';

describe('Display Code Rules & History Governance (Part 1)', () => {
  describe('validateDisplayCodeFormat', () => {
    it('normalizes valid display codes to uppercase and accepts hyphens/underscores', () => {
      expect(validateDisplayCodeFormat(' 203696-minh-huy ')).toBe(
        '203696-MINH-HUY',
      );
      expect(validateDisplayCodeFormat('IMP_5F656CB4')).toBe('IMP_5F656CB4');
      expect(validateDisplayCodeFormat('KH1')).toBe('KH1');
    });

    it('rejects too-short, too-long, spaced, or special-character codes', () => {
      expect(() => validateDisplayCodeFormat('AB')).toThrow(BadRequestException);
      expect(() => validateDisplayCodeFormat('A'.repeat(41))).toThrow(
        BadRequestException,
      );
      expect(() => validateDisplayCodeFormat('HS 2026')).toThrow(
        BadRequestException,
      );
      expect(() => validateDisplayCodeFormat('-HS-001')).toThrow(
        BadRequestException,
      );
      expect(() => validateDisplayCodeFormat('HS@001')).toThrow(
        BadRequestException,
      );
    });
  });

  describe('normalizeDisplayCodeReason', () => {
    it('requires a non-empty reason of at least 3 characters', () => {
      expect(() => normalizeDisplayCodeReason('')).toThrow(BadRequestException);
      expect(() => normalizeDisplayCodeReason('  ab  ')).toThrow(
        BadRequestException,
      );
      expect(normalizeDisplayCodeReason('  Cập nhật theo hợp đồng  ')).toBe(
        'Cập nhật theo hợp đồng',
      );
    });
  });

  describe('buildInitialDisplayCode', () => {
    it('sanitizes system code when explicit display code is omitted', () => {
      expect(buildInitialDisplayCode('imp 5f656cb4')).toBe('IMP-5F656CB4');
      expect(buildInitialDisplayCode('IMP-5F656CB4', 'minh-huy-01')).toBe(
        'MINH-HUY-01',
      );
    });
  });

  describe('DisplayCodeService', () => {
    it('throws ConflictException when displayCode collides case-insensitively within organization', async () => {
      const qb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({ id: 'existing-id' }),
      };
      const repo = { createQueryBuilder: jest.fn(() => qb) } as any;
      const historyRepo = { create: jest.fn(), save: jest.fn(), find: jest.fn() } as any;
      const auditService = { record: jest.fn() } as any;
      const service = new DisplayCodeService(historyRepo, auditService);

      await expect(
        service.assertUniqueDisplayCode(
          repo,
          'dossier',
          'org-1',
          '203696-MINH-HUY',
          'dossier-1',
          'Hồ sơ',
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('records DisplayCodeHistory and AuditLog with actor, old/new codes, status, and reason', async () => {
      const savedEntry = { id: 'hist-1' };
      const txHistoryRepo = {
        create: jest.fn((x) => x),
        save: jest.fn().mockResolvedValue(savedEntry),
      };
      const manager = {
        getRepository: jest.fn(() => txHistoryRepo),
      } as any;
      const auditService = { record: jest.fn().mockResolvedValue(undefined) } as any;
      const service = new DisplayCodeService({} as any, auditService);

      const res = await service.recordChange(manager, {
        organizationId: 'org-1',
        entityType: 'DOSSIER',
        entityId: 'dos-1',
        oldDisplayCode: 'IMP-OLD',
        newDisplayCode: '203696-MINH-HUY',
        reason: 'Đồng bộ mã hợp đồng kế toán',
        changedBy: 'user-sales-1',
        entityStatusAtChange: 'APPROVED',
      });

      expect(res).toEqual(savedEntry);
      expect(txHistoryRepo.create).toHaveBeenCalledWith({
        organizationId: 'org-1',
        entityType: 'DOSSIER',
        entityId: 'dos-1',
        oldDisplayCode: 'IMP-OLD',
        newDisplayCode: '203696-MINH-HUY',
        reason: 'Đồng bộ mã hợp đồng kế toán',
        changedBy: 'user-sales-1',
        entityStatusAtChange: 'APPROVED',
      });
      expect(auditService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'DOSSIER_DISPLAY_CODE_CHANGED',
          entityId: 'dos-1',
          beforeData: { displayCode: 'IMP-OLD' },
          afterData: {
            displayCode: '203696-MINH-HUY',
            reason: 'Đồng bộ mã hợp đồng kế toán',
            entityStatusAtChange: 'APPROVED',
          },
        }),
      );
    });
  });
});
