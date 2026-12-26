import { useCallback, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { App as AntApp } from 'antd';
import { API_BASE_URL } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { notificationSound } from '@/lib/notification-sound';
import { safeRedirectPath } from '@/lib/session-manager';
import { notificationsService } from '@/services/notifications.service';
import { useAuthStore } from '@/lib/stores/auth-store';
import { bindUIStoreCrossTabSync, useUIStore } from '@/lib/stores/ui-store';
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
  const setConnectionStatus = useUIStore((state) => state.setConnectionStatus);
  const setReconnectAttempt = useUIStore((state) => state.setReconnectAttempt);
  const reconnectTrigger = useUIStore((state) => state.reconnectTrigger);
  const userId = useAuthStore((state) => state.user?.id);

  useEffect(() => {
    if (!enabled) return;
    const disarmSound = notificationSound.armUnlockOnFirstGesture();
    const unbindCrossTabSync = bindUIStoreCrossTabSync();
    return () => {
      disarmSound();
      unbindCrossTabSync();
    };
  }, [enabled]);

  const handleOpen = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all });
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
          if (newNotif.type === 'PAYMENT') {
            queryClient.invalidateQueries({
              queryKey: queryKeys.dashboards.all,
            });
          }

          const dossierId = newNotif.metadata?.dossierId;
          if (dossierId) {
            queryClient.invalidateQueries({
              queryKey: queryKeys.dossiers.changeRequests(dossierId),
            });
            if (newNotif.type === 'PAYMENT') {
              queryClient.invalidateQueries({
                queryKey: queryKeys.payments.financeSummary(dossierId),
              });
              queryClient.invalidateQueries({
                queryKey: queryKeys.payments.dossierPayments(dossierId),
              });
            }
          }

          let toastMarkedRead = Boolean(newNotif.isRead);
          notification.info({
            title: newNotif.title,
            description: newNotif.content,
            placement: 'topRight',
            duration: 5,
            onClick: () => {
              if (!toastMarkedRead && newNotif.id) {
                toastMarkedRead = true;
                void notificationsService
                  .markAsRead(newNotif.id)
                  .then(() => {
                    queryClient.invalidateQueries({
                      queryKey: queryKeys.notifications.all,
                    });
                  })
                  .catch(() => {
                    toastMarkedRead = false;
                  });
              }
              const targetUrl = safeRedirectPath(newNotif.linkUrl, '');
              if (targetUrl) {
                router.push(targetUrl);
              }
            },
          });

          void notificationSound.playForNotification(
            { id: newNotif.id, createdAt: newNotif.createdAt },
            { enabled: () => useUIStore.getState().notificationSoundEnabled },
          );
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
    setConnectionStatus('connected');
    setReconnectAttempt(0);
  }, [setConnectionStatus, setReconnectAttempt]);

  useSseLifecycle({
    url: `${API_BASE_URL}/notifications/stream`,
    enabled,
    reconnectTrigger,
    authKey: userId,
    onStatusChange: setConnectionStatus,
    onAttemptChange: setReconnectAttempt,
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
