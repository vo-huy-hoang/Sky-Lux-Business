import { EntityManager } from 'typeorm';
import { createDossierImportCodeAllocator } from './dossier-import-code.util';

describe('dossier import code allocation', () => {
  const now = new Date('2026-12-29T03:00:00Z');

  it('reuses the first available number and avoids codes used by another sales account', async () => {
    const manager = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'sales-1', fullName: 'Nguyễn Thu Hà' }),
      query: jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          {
            code: 'THUHA26121',
            import_user_id: 'sales-1',
            import_period: '2026-12',
            import_count: 1,
          },
          {
            code: 'THUHA26123',
            import_user_id: 'sales-1',
            import_period: '2026-12',
            import_count: 3,
          },
          {
            code: 'THUHA26124',
            import_user_id: 'sales-2',
            import_period: '2026-12',
            import_count: 4,
          },
        ]),
    };
    const allocate = await createDossierImportCodeAllocator(
      manager as unknown as EntityManager,
      'org-1',
      'sales-1',
      now,
    );
    expect(allocate()).toEqual({
      code: 'THUHA26122',
      importCount: 2,
      importPeriod: '2026-12',
      importUserId: 'sales-1',
    });
    expect(allocate().code).toBe('THUHA26125');
    expect(manager.query).toHaveBeenCalledTimes(2);
  });

  it('rejects an unknown importing account', async () => {
    const manager = { findOne: jest.fn().mockResolvedValue(null) };
    await expect(
      createDossierImportCodeAllocator(
        manager as unknown as EntityManager,
        'org-1',
        'missing',
        now,
      ),
    ).rejects.toThrow('Không tìm thấy tên tài khoản đã import hồ sơ');
  });
});
