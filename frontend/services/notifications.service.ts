import { http, RequestOptions } from '@/lib/http-transport';
import {
  NotificationItem,
  NotificationQuery,
  PaginatedNotificationsResponse,
  UnreadCountResponse,
} from '@/types/notification';

export const notificationsService = {
  getNotifications: (
    params?: NotificationQuery,
    options?: RequestOptions,
  ): Promise<PaginatedNotificationsResponse> =>
    http.getPaginated<NotificationItem>('/notifications', {
      params,
      signal: options?.signal,
    }),

  getUnreadCount: (
    options?: RequestOptions,
  ): Promise<UnreadCountResponse> =>
    http.get<UnreadCountResponse>('/notifications/unread-count', {
      signal: options?.signal,
    }),

  getNotification: (
    id: string,
    options?: RequestOptions,
  ): Promise<NotificationItem> =>
    http.get<NotificationItem>(`/notifications/${id}`, {
      signal: options?.signal,
    }),

  markAsRead: (id: string): Promise<NotificationItem> =>
    http.patch<NotificationItem>(`/notifications/${id}/read`),

  markAllAsRead: (): Promise<{ updatedCount: number }> =>
    http.patch<{ updatedCount: number }>('/notifications/read-all'),

  deleteNotification: (id: string): Promise<void> =>
    http.delete<void>(`/notifications/${id}`),
};
