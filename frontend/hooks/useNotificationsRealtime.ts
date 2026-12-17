import { useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { App as AntApp } from 'antd';
import { API_BASE_URL } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { notificationsService } from '@/services/notifications.service';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useUIStore } from '@/lib/stores/ui-store';
import { NotificationItem, NotificationQuery } from '@/types/notification';
import { useSseLifecycle } from '@/hooks/useSseLifecycle';

/**
 * Hook kết nối luồng Server-Sent Events (SSE) nhận thông báo thời gian thực
 */
export function useNotificationsRealtime(options?: { enabled?: boolean }) {
  const enabled = options?.enabled ?? true;
  const { notification } = AntApp.useApp();
  const queryClient = useQueryClient();
  const router = useRouter();
  const setNotificationsStatus = useUIStore((state) => state.setNotificationsStatus);
  const reconnectTrigger = useUIStore((state) => state.reconnectTrigger);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  const handleOpen = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all });
    queryClient.invalidateQueries({ queryKey: queryKeys.notifications.unreadCount() });
  }, [queryClient]);

  const handleMessage = useCallback(
    (event: MessageEvent) => {
      try {
        const parsed = JSON.parse(event.data);
        const { type, payload } = parsed as { type: string; payload: any };

        if (type === 'notification.created') {
          const newNotif = payload as NotificationItem;
          queryClient.invalidateQueries({
            queryKey: queryKeys.notifications.lists(),
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.notifications.unreadCount(),
          });

          if (newNotif.type === 'TASK') {
            queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
          }
          if (newNotif.type === 'KPI' || newNotif.type === 'DOSSIER') {
            queryClient.invalidateQueries({ queryKey: queryKeys.kpis.all });
            if (newNotif.type === 'DOSSIER') {
              queryClient.invalidateQueries({
                queryKey: queryKeys.dashboards.all,
              });
            }
          }

          const dossierId = newNotif.metadata?.dossierId;
          if (dossierId) {
            queryClient.invalidateQueries({
              queryKey: queryKeys.dossiers.changeRequests(dossierId),
            });
          }

          notification.info({
            title: newNotif.title,
            description: newNotif.content,
            placement: 'topRight',
            duration: 5,
            onClick: () => {
              if (newNotif.linkUrl) {
                router.push(newNotif.linkUrl);
              }
            },
          });
        } else if (type === 'notification.read') {
          queryClient.invalidateQueries({
            queryKey: queryKeys.notifications.lists(),
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.notifications.unreadCount(),
          });
        } else if (type === 'notification.unread_count') {
          const { unreadCount } = payload as { unreadCount: number };
          queryClient.setQueryData(queryKeys.notifications.unreadCount(), {
            unreadCount,
          });
          queryClient.invalidateQueries({
            queryKey: queryKeys.notifications.unreadCount(),
          });
        } else if (type === 'payment.updated') {
          const { dossierId } = payload as { dossierId?: string };
          if (dossierId) {
            queryClient.invalidateQueries({
              queryKey: queryKeys.payments.financeSummary(dossierId),
            });
            queryClient.invalidateQueries({
              queryKey: queryKeys.payments.dossierPayments(dossierId),
            });
          }
        }
      } catch (err) {
        console.error('Lỗi phân giải SSE Notification:', err);
      }
    },
    [notification, queryClient, router],
  );

  const handleVisibleWhileConnected = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.notifications.unreadCount() });
  }, [queryClient]);

  const handleCleanup = useCallback(() => {
    setNotificationsStatus('connected');
  }, [setNotificationsStatus]);

  useSseLifecycle({
    url: `${API_BASE_URL}/notifications/stream`,
    enabled,
    reconnectTrigger,
    authKey: isAuthenticated,
    onStatusChange: setNotificationsStatus,
    onOpen: handleOpen,
    onMessage: handleMessage,
    onVisibleWhileConnected: handleVisibleWhileConnected,
    onCleanup: handleCleanup,
  });

  return null;
}

/**
 * Hook lấy danh sách thông báo phân trang (TanStack Query)
 */
export function useNotificationsQuery(
  queryDto: NotificationQuery = {},
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: queryKeys.notifications.list(queryDto),
    queryFn: ({ signal }) =>
      notificationsService.getNotifications(queryDto, { signal }),
    enabled: options?.enabled ?? true,
  });
}

/**
 * Hook lấy số lượng thông báo chưa đọc
 */
export function useUnreadNotificationsCountQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: queryKeys.notifications.unreadCount(),
    queryFn: ({ signal }) => notificationsService.getUnreadCount({ signal }),
    enabled: options?.enabled ?? true,
    refetchInterval: 60000, // Định kỳ 60s thăm dò dự phòng
  });
}

/**
 * Hook đánh dấu 1 thông báo là đã đọc
 */
export function useMarkNotificationReadMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => notificationsService.markAsRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.all,
      });
    },
  });
}

/**
 * Hook đánh dấu tất cả thông báo là đã đọc
 */
export function useMarkAllNotificationsReadMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => notificationsService.markAllAsRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.all,
      });
    },
  });
}
