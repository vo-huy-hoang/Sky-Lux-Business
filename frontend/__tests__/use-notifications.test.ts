import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import {
  useNotificationsRealtime,
  useNotificationsQuery,
  useUnreadNotificationsCountQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
} from '@/hooks/useNotificationsRealtime';
import { queryKeys } from '@/lib/query-keys';
import { mapBackendType } from '@/lib/notification-mapper';
import { notificationSound } from '@/lib/notification-sound';
import { useUIStore } from '@/lib/stores/ui-store';
import { notificationsService } from '@/services/notifications.service';
import { NotificationItem } from '@/types/notification';

const mockPush = jest.fn();
const mockNotificationInfo = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('antd', () => ({
  App: {
    useApp: () => ({
      notification: { info: mockNotificationInfo },
    }),
  },
}));

jest.mock('@/services/notifications.service', () => ({
  notificationsService: {
    getNotifications: jest.fn(),
    getUnreadCount: jest.fn(),
    getNotification: jest.fn(),
    markAsRead: jest.fn(),
    markAllAsRead: jest.fn(),
    deleteNotification: jest.fn(),
  },
}));

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
  return { Wrapper, queryClient };
};

const installFakeEventSource = () => {
  const instances: Array<{
    onopen: (() => void) | null;
    onerror: ((event?: Event) => void) | null;
    onmessage: ((event: MessageEvent) => void) | null;
    close: jest.Mock;
  }> = [];
  const OriginalEventSource = global.EventSource;
  (global as any).EventSource = jest.fn(() => {
    const instance = {
      onopen: null,
      onerror: null,
      onmessage: null,
      close: jest.fn(),
    };
    instances.push(instance);
    return instance;
  });

  return {
    instances,
    restore: () => {
      (global as any).EventSource = OriginalEventSource;
    },
  };
};

describe('useNotifications hooks', () => {
  const notifId = 'notif-uuid-123';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const mockNotifItem: NotificationItem = {
    id: notifId,
    organizationId: 'org-uuid-1',
    userId: 'user-uuid-1',
    title: 'Nhiệm vụ mới',
    content: 'Bạn đã được giao nhiệm vụ mới',
    type: 'TASK',
    isRead: false,
    linkUrl: '/tasks',
    createdAt: '2026-09-04T11:00:00.000Z',
    updatedAt: '2026-09-04T11:00:00.000Z',
  };

  it('useNotificationsQuery fetches paginated notifications', async () => {
    const mockResponse = {
      items: [mockNotifItem],
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
    };
    (notificationsService.getNotifications as jest.Mock).mockResolvedValueOnce(
      mockResponse,
    );

    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () => useNotificationsQuery({ limit: 20 }),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(mockResponse);
    expect(notificationsService.getNotifications).toHaveBeenCalledWith(
      { limit: 20 },
      { signal: expect.anything() },
    );
  });

  it('useUnreadNotificationsCountQuery fetches unread count', async () => {
    const mockCount = { unreadCount: 7 };
    (notificationsService.getUnreadCount as jest.Mock).mockResolvedValueOnce(
      mockCount,
    );

    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () => useUnreadNotificationsCountQuery(),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(mockCount);
    expect(notificationsService.getUnreadCount).toHaveBeenCalledWith({
      signal: expect.anything(),
    });
  });

  it('useMarkNotificationReadMutation marks single notification as read', async () => {
    const updated = { ...mockNotifItem, isRead: true };
    (notificationsService.markAsRead as jest.Mock).mockResolvedValueOnce(updated);

    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () => useMarkNotificationReadMutation(),
      { wrapper: Wrapper },
    );

    result.current.mutate(notifId);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(notificationsService.markAsRead).toHaveBeenCalledWith(notifId);
  });

  it('useMarkAllNotificationsReadMutation marks all notifications as read', async () => {
    (notificationsService.markAllAsRead as jest.Mock).mockResolvedValueOnce({
      updatedCount: 5,
    });

    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () => useMarkAllNotificationsReadMutation(),
      { wrapper: Wrapper },
    );

    result.current.mutate();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(notificationsService.markAllAsRead).toHaveBeenCalled();
  });

  it('useNotificationsRealtime invalidates KPI queries and navigates when receiving KPI notification', () => {
    const fakeSse = installFakeEventSource();

    try {
      const { Wrapper, queryClient } = createWrapper();
      const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

      renderHook(() => useNotificationsRealtime({ enabled: true }), {
        wrapper: Wrapper,
      });

      expect(fakeSse.instances).toHaveLength(1);

      act(() => {
        fakeSse.instances[0].onmessage?.({
          data: JSON.stringify({
            type: 'notification.created',
            payload: {
              id: 'kpi-notif-1',
              title: 'KPI mới được giao: Doanh thu',
              content: 'Quản lý đã giao chỉ tiêu Doanh thu (100.000.000 đ).',
              type: 'KPI',
              linkUrl: '/kpi',
            },
          }),
        } as MessageEvent);
      });

      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: queryKeys.kpis.all,
      });
      expect(invalidateSpy).not.toHaveBeenCalledWith({
        queryKey: queryKeys.notifications.unreadCount(),
      });
      expect(invalidateSpy).not.toHaveBeenCalledWith({
        queryKey: queryKeys.tasks.all,
      });
      expect(mapBackendType('KPI')).toBe('info');
      expect(mockNotificationInfo).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'KPI mới được giao: Doanh thu',
        }),
      );

      const toastConfig = mockNotificationInfo.mock.calls[0][0];
      (notificationsService.markAsRead as jest.Mock).mockResolvedValueOnce({
        id: 'kpi-notif-1',
        isRead: true,
      });
      toastConfig.onClick?.();
      expect(notificationsService.markAsRead).toHaveBeenCalledWith('kpi-notif-1');
      expect(mockPush).toHaveBeenCalledWith('/kpi');

      // Receiving a DOSSIER approval notification invalidates live KPI and dashboard queries
      invalidateSpy.mockClear();
      act(() => {
        fakeSse.instances[0].onmessage?.({
          data: JSON.stringify({
            type: 'notification.created',
            payload: {
              id: 'dossier-notif-1',
              title: 'Hồ sơ HS01 đã được phê duyệt',
              content: 'Hồ sơ đã được phê duyệt thành công.',
              type: 'DOSSIER',
              linkUrl: '/dossiers/d-1',
              metadata: { dossierId: 'd-1', action: 'APPROVE' },
            },
          }),
        } as MessageEvent);
      });

      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: queryKeys.kpis.all,
      });
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: queryKeys.dashboards.all,
      });
    } finally {
      fakeSse.restore();
    }
  });

  it('triggers notification sound strictly on live notification.created and respects mute state', () => {
    const fakeSse = installFakeEventSource();

    const cleanupUnlock = jest.fn();
    const armSpy = jest
      .spyOn(notificationSound, 'armUnlockOnFirstGesture')
      .mockReturnValue(cleanupUnlock);
    const playSpy = jest
      .spyOn(notificationSound, 'playForNotification')
      .mockResolvedValue(true);

    try {
      useUIStore.setState({ notificationSoundEnabled: true });
      const { Wrapper } = createWrapper();
      const { unmount } = renderHook(
        () => useNotificationsRealtime({ enabled: true }),
        { wrapper: Wrapper },
      );

      expect(armSpy).toHaveBeenCalledTimes(1);

      // Connect, reconnect, visibility return, and non-creation events must NEVER trigger sound
      act(() => {
        fakeSse.instances[0].onopen?.();
        fakeSse.instances[0].onopen?.();
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          value: 'visible',
        });
        document.dispatchEvent(new Event('visibilitychange'));
        fakeSse.instances[0].onmessage?.({
          data: JSON.stringify({
            type: 'notification.read',
            payload: { id: 'old-1' },
          }),
        } as MessageEvent);
        fakeSse.instances[0].onmessage?.({
          data: JSON.stringify({
            type: 'notification.unread_count',
            payload: { unreadCount: 3 },
          }),
        } as MessageEvent);
        fakeSse.instances[0].onmessage?.({
          data: JSON.stringify({
            type: 'payment.updated',
            payload: { dossierId: 'dos-1' },
          }),
        } as MessageEvent);
      });

      expect(playSpy).not.toHaveBeenCalled();

      // Live notification.created plays sound when enabled
      act(() => {
        fakeSse.instances[0].onmessage?.({
          data: JSON.stringify({
            type: 'notification.created',
            payload: {
              id: 'live-notif-1',
              title: 'Hồ sơ mới',
              content: 'Cần thẩm định',
              type: 'DOSSIER',
              createdAt: '2026-12-26T02:00:00.000Z',
            },
          }),
        } as MessageEvent);
      });

      expect(playSpy).toHaveBeenCalledTimes(1);
      expect(playSpy).toHaveBeenCalledWith(
        { id: 'live-notif-1', createdAt: '2026-12-26T02:00:00.000Z' },
        { enabled: expect.any(Function) },
      );
      const firstEnabled = playSpy.mock.calls[0][1].enabled;
      expect(typeof firstEnabled === 'function' ? firstEnabled() : firstEnabled).toBe(true);

      // Muted state is read dynamically by the enabled getter
      useUIStore.setState({ notificationSoundEnabled: false });
      act(() => {
        fakeSse.instances[0].onmessage?.({
          data: JSON.stringify({
            type: 'notification.created',
            payload: {
              id: 'live-notif-2',
              title: 'Hồ sơ mới 2',
              content: 'Cần thẩm định',
              type: 'DOSSIER',
              createdAt: '2026-12-26T02:00:05.000Z',
            },
          }),
        } as MessageEvent);
      });

      expect(playSpy).toHaveBeenCalledTimes(2);
      expect(playSpy).toHaveBeenLastCalledWith(
        { id: 'live-notif-2', createdAt: '2026-12-26T02:00:05.000Z' },
        { enabled: expect.any(Function) },
      );
      const secondEnabled = playSpy.mock.calls[1][1].enabled;
      expect(typeof secondEnabled === 'function' ? secondEnabled() : secondEnabled).toBe(false);

      unmount();
      expect(cleanupUnlock).toHaveBeenCalledTimes(1);
    } finally {
      armSpy.mockRestore();
      playSpy.mockRestore();
      fakeSse.restore();
    }
  });
});
