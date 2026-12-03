import { act, renderHook, waitFor } from '@testing-library/react';
import { dossiersService } from '@/services/dossiers.service';
import {
  useArchivedDossiersList,
  useCreateDossierComment,
  useDeleteDossier,
  useDossierDetail,
  useDossiersList,
  usePurgeDossier,
  useRestoreDossier,
  useUpdateDossierMetadata,
} from '@/hooks/dossiers';
import { queryKeys } from '@/lib/query-keys';
import {
  createHookWrapper,
  FakeHttpTransport,
  installFakeHttpTransport,
} from './test-utils';

describe('DossiersService & Hooks (HttpTransport Seam Integration)', () => {
  const dossierId = 'dossier-uuid-123';
  let transport: FakeHttpTransport;
  let restoreTransport: () => void;

  const mockDossier = {
    id: dossierId,
    code: 'HS001',
    name: 'VIP Tour',
    status: 'DRAFT',
  };

  const mockCommentItem = {
    id: 'comment-uuid-456',
    organizationId: 'org-uuid',
    dossierId,
    userId: 'user-uuid',
    content: 'Trao đổi về lịch trình đón khách',
    createdAt: '2026-08-30T00:00:00.000Z',
    updatedAt: '2026-08-30T00:00:00.000Z',
  };

  beforeEach(() => {
    const installed = installFakeHttpTransport();
    transport = installed.transport;
    restoreTransport = installed.restore;
  });

  afterEach(() => {
    restoreTransport();
  });

  it('normalizes legacy { items, total, page, limit } dossier responses via HttpTransport.getPaginated', async () => {
    transport.on('GET', '/dossiers', () => ({
      items: [mockDossier],
      total: 42,
      page: 2,
      limit: 10,
    }));

    const result = await dossiersService.getDossiers({
      statuses: ['COMPLETED', 'LOCKED'],
      scheduleFrom: '2026-12-01',
      scheduleTo: '2026-12-31',
      page: 2,
      limit: 10,
    });

    expect(transport.get).toHaveBeenCalledWith('/dossiers', {
      params: {
        statuses: 'COMPLETED,LOCKED',
        scheduleFrom: '2026-12-01',
        scheduleTo: '2026-12-31',
        page: 2,
        limit: 10,
      },
      signal: undefined,
    });
    expect(result).toEqual({
      data: [mockDossier],
      meta: {
        page: 2,
        pageSize: 10,
        total: 42,
        totalPages: 5,
      },
    });
  });

  it('preserves server meta.summary metrics and serializes statuses on archived dossiers', async () => {
    transport.on('GET', '/dossiers', () => ({
      data: [mockDossier],
      meta: {
        page: 1,
        pageSize: 10,
        total: 42,
        totalPages: 5,
        summary: { total: 42, waiting: 15, approved: 20, needsChanges: 7 },
      },
    }));
    transport.on('GET', '/dossiers/archived', () => ({
      items: [{ ...mockDossier, deletedAt: '2026-11-01T00:00:00.000Z' }],
      total: 1,
    }));

    const list = await dossiersService.getDossiers({ page: 1, limit: 10 });
    expect(list.meta.summary).toEqual({
      total: 42,
      waiting: 15,
      approved: 20,
      needsChanges: 7,
    });

    const archived = await dossiersService.getArchivedDossiers({
      statuses: ['DRAFT', 'NEED_CHANGES'],
      page: 1,
      limit: 10,
    });

    expect(transport.get).toHaveBeenLastCalledWith('/dossiers/archived', {
      params: {
        statuses: 'DRAFT,NEED_CHANGES',
        page: 1,
        limit: 10,
      },
      signal: undefined,
    });
    expect(archived.data).toHaveLength(1);
    expect(archived.meta.total).toBe(1);
  });

  it('forwards AbortSignal and optional delete reason across dossier mutations', async () => {
    const controller = new AbortController();
    transport.on('DELETE', `/dossiers/${dossierId}`, () => undefined);
    transport.on('POST', `/dossiers/${dossierId}/restore`, () => mockDossier);
    transport.on('DELETE', `/dossiers/${dossierId}/purge`, () => undefined);

    await dossiersService.deleteDossier(dossierId, 'Xóa thử nghiệm', {
      signal: controller.signal,
    });
    expect(transport.delete).toHaveBeenCalledWith(`/dossiers/${dossierId}`, {
      params: { reason: 'Xóa thử nghiệm' },
      signal: controller.signal,
    });

    await dossiersService.deleteDossier(dossierId);
    expect(transport.delete).toHaveBeenLastCalledWith(
      `/dossiers/${dossierId}`,
      { params: undefined, signal: undefined },
    );

    const restored = await dossiersService.restoreDossier(dossierId, {
      signal: controller.signal,
    });
    expect(restored).toEqual(mockDossier);
    expect(transport.post).toHaveBeenCalledWith(
      `/dossiers/${dossierId}/restore`,
      {},
      { signal: controller.signal },
    );

    await dossiersService.purgeDossier(dossierId, {
      signal: controller.signal,
    });
    expect(transport.delete).toHaveBeenLastCalledWith(
      `/dossiers/${dossierId}/purge`,
      { signal: controller.signal },
    );
  });

  it('integrates dossier query and mutation hooks through TestProviders with cache invalidation', async () => {
    const { Wrapper, queryClient } = createHookWrapper({ transport });
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');
    const removeSpy = jest.spyOn(queryClient, 'removeQueries');

    transport
      .on('GET', '/dossiers', () => ({ items: [mockDossier], total: 1 }))
      .on('GET', '/dossiers/archived', () => ({ items: [], total: 0 }))
      .on('GET', `/dossiers/${dossierId}`, () => mockDossier)
      .on('PATCH', `/dossiers/${dossierId}`, ({ data }) => ({
        ...mockDossier,
        ...(data as Record<string, unknown>),
      }))
      .on('POST', `/dossiers/${dossierId}/comments`, () => mockCommentItem)
      .on('POST', `/dossiers/${dossierId}/restore`, () => mockDossier)
      .on('DELETE', `/dossiers/${dossierId}`, () => undefined)
      .on('DELETE', `/dossiers/${dossierId}/purge`, () => undefined);

    const { result: listHook } = renderHook(
      () => useDossiersList({ statuses: ['DRAFT'] }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(listHook.current.isSuccess).toBe(true));
    expect(listHook.current.data?.data).toEqual([mockDossier]);

    const { result: archivedHook } = renderHook(
      () => useArchivedDossiersList({ page: 1, limit: 10 }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(archivedHook.current.isSuccess).toBe(true));
    expect(archivedHook.current.data?.meta.total).toBe(0);

    const { result: detailHook } = renderHook(
      () => useDossierDetail(dossierId),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(detailHook.current.isSuccess).toBe(true));
    expect(detailHook.current.data?.code).toBe('HS001');

    const { result: updateHook } = renderHook(
      () => useUpdateDossierMetadata(),
      { wrapper: Wrapper },
    );
    await act(async () => {
      await updateHook.current.mutateAsync({
        id: dossierId,
        data: { name: 'Updated Tour' },
      });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.dossiers.detail(dossierId),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.dossiers.all,
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.dashboards.all,
    });

    const { result: commentHook } = renderHook(() => useCreateDossierComment(), {
      wrapper: Wrapper,
    });
    await act(async () => {
      await commentHook.current.mutateAsync({
        dossierId,
        payload: { content: 'Trao đổi về lịch trình đón khách' },
      });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.dossiers.comments(dossierId),
    });

    const { result: deleteHook } = renderHook(() => useDeleteDossier(), {
      wrapper: Wrapper,
    });
    await act(async () => {
      await deleteHook.current.mutateAsync({
        id: dossierId,
        reason: 'Xóa nháp',
      });
    });
    expect(removeSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.dossiers.detail(dossierId),
    });

    const { result: restoreHook } = renderHook(() => useRestoreDossier(), {
      wrapper: Wrapper,
    });
    await act(async () => {
      await restoreHook.current.mutateAsync(dossierId);
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.dossiers.detail(dossierId),
    });

    const { result: purgeHook } = renderHook(() => usePurgeDossier(), {
      wrapper: Wrapper,
    });
    await act(async () => {
      await purgeHook.current.mutateAsync(dossierId);
    });
    expect(removeSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.dossiers.detail(dossierId),
    });
  });
});
