import { BadRequestException } from '@nestjs/common';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { ParseTrashEntityPipe, TrashController } from './trash.controller';
import type { TrashService } from './trash.service';

describe('TrashController & ParseTrashEntityPipe', () => {
  const actor = {
    id: 'user-1',
    organizationId: 'org-1',
    roles: ['CEO_ADMIN'],
    permissions: ['*'],
  } as CurrentUserPayload;

  it('validates entity route param and rejects unknown entities', () => {
    const pipe = new ParseTrashEntityPipe();
    expect(pipe.transform('customers')).toBe('customers');
    expect(pipe.transform('estimates')).toBe('estimates');
    expect(() => pipe.transform('dossiers')).toThrow(BadRequestException);
    expect(() => pipe.transform('unknown')).toThrow(BadRequestException);
  });

  it('delegates list and restore calls cleanly to TrashService', async () => {
    const trashService = {
      list: jest.fn().mockResolvedValue({ data: [], meta: { total: 0 } }),
      restore: jest.fn().mockResolvedValue({ restored: true }),
    } as unknown as TrashService;
    const controller = new TrashController(trashService);

    await expect(
      controller.list(actor, 'customers', {
        page: 2,
        pageSize: 10,
        search: 'abc',
      }),
    ).resolves.toEqual({ data: [], meta: { total: 0 } });
    expect(trashService.list).toHaveBeenCalledWith(actor, 'customers', {
      page: 2,
      pageSize: 10,
      search: 'abc',
    });

    await expect(
      controller.restore(
        actor,
        'suppliers',
        '11111111-1111-4111-8111-111111111111',
      ),
    ).resolves.toEqual({ restored: true });
    expect(trashService.restore).toHaveBeenCalledWith(
      actor,
      'suppliers',
      '11111111-1111-4111-8111-111111111111',
    );
  });
});
