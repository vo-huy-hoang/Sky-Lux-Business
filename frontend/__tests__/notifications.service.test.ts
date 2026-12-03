import { act, renderHook, waitFor } from '@testing-library/react';
import { notificationsService } from '@/services/notifications.service';
import {
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
  useNotificationsQuery,
  useUnreadNotificationsCountQuery,
} from '@/hooks/useNotificationsRealtime';
import { queryKeys } from '@/lib/query-keys';
import { NotificationItem } from '@/types/notification';
import {
  createHookWrapper,
  FakeHttpTransport,
  installFakeHttpTransport,
} from './test-utils';

describe('NotificationsService & Hooks (HttpTransport Seam Integration)', () => {
  const notifId = 'notif-uuid-123';
  let transport: FakeHttpTransport;
  let restoreTransport: () => void;

  const mockNotifItem: NotificationItem = {
    id: notifId,
    organizationId: 'org-uuid-1',
    userId: 'user-uuid-1',
    title: 'Hồ sơ mới cần duyệt',
    content: 'Sales đã nộp hồ sơ HS-001',
    type: 'DOSSIER',
    isRead: false,
    linkUrl: '/dossiers/hs-1',
    metadata: { dossierId: 'hs-1' },
    createdAt: '2026-09-04T10:00:00.000Z',
    updatedAt: '2026-09-04T10:00:00.000Z',
  };

  beforeEach(() => {
    const installed = installFakeHttpTransport();
    transport = installed.transport;
    restoreTransport = installed.restore;
  });

  afterEach(() => {
    restoreTransport();
  });

  it('normalizes legacy { items, total } notifications list and forwards AbortSignal', async () => {
    const controller = new AbortController();
    transport
      .on('GET', '/notifications', () => ({
        items: [mockNotifItem],
        total: 1,
        page: 1,
        limit: 10,
      }))
      .on('GET', '/notifications/unread-count', () => ({ unreadCount: 5 }))
      .on('GET', `/notifications/${notifId}`, () => mockNotifItem)
      .on('DELETE', `/notifications/${notifId}`, () => undefined);

    const list = await notificationsService.getNotifications(
      { page: 1, limit: 10, isRead: false },
      { signal: controller.signal },
    );
    expect(list).toEqual({
      data: [mockNotifItem],
      meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
    });
    expect(transport.get).toHaveBeenCalledWith('/notifications', {
      params: { page: 1, limit: 10, isRead: false },
      signal: controller.signal,
    });

    const unread = await notificationsService.getUnreadCount({
      signal: controller.signal,
    });
    expect(unread).toEqual({ unreadCount: 5 });

    const single = await notificationsService.getNotification(notifId, {
      signal: controller.signal,
    });
    expect(single).toEqual(mockNotifItem);

    await notificationsService.deleteNotification(notifId);
    expect(transport.delete).toHaveBeenCalledWith(
      `/notifications/${notifId}`,
      undefined,
    );
  });

  it('integrates notification queries and read mutations via TestProviders and invalidates TanStack Query cache', async () => {
    const { Wrapper, queryClient } = createHookWrapper({ transport });
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

    transport
      .on('GET', '/notifications', () => ({
        data: [mockNotifItem],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }))
      .on('GET', '/notifications/unread-count', () => ({ unreadCount: 4 }))
      .on('PATCH', `/notifications/${notifId}/read`, () => ({
        ...mockNotifItem,
        isRead: true,
      }))
      .on('PATCH', '/notifications/read-all', () => ({ updatedCount: 4 }));

    const { result: listHook } = renderHook(
      () => useNotificationsQuery({ limit: 20 }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(listHook.current.isSuccess).toBe(true));
    expect(listHook.current.data?.data).toEqual([mockNotifItem]);

    const { result: countHook } = renderHook(
      () => useUnreadNotificationsCountQuery(),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(countHook.current.isSuccess).toBe(true));
    expect(countHook.current.data).toEqual({ unreadCount: 4 });

    const { result: markOneHook } = renderHook(
      () => useMarkNotificationReadMutation(),
      { wrapper: Wrapper },
    );
    await act(async () => {
      await markOneHook.current.mutateAsync(notifId);
    });
    expect(transport.patch).toHaveBeenCalledWith(
      `/notifications/${notifId}/read`,
      undefined,
      undefined,
    );
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.notifications.all,
    });

    const { result: markAllHook } = renderHook(
      () => useMarkAllNotificationsReadMutation(),
      { wrapper: Wrapper },
    );
    await act(async () => {
      await markAllHook.current.mutateAsync();
    });
    expect(transport.patch).toHaveBeenCalledWith(
      '/notifications/read-all',
      undefined,
      undefined,
    );
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.notifications.all,
    });
  });
});
