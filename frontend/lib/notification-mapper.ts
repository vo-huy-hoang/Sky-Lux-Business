import { NotificationItem } from '@/types/notification';

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt: string;
  actionUrl?: string;
  metadata?: Record<string, any>;
}

export function mapBackendType(
  type?: string,
): 'info' | 'success' | 'warning' | 'error' {
  switch (type?.toUpperCase()) {
    case 'APPROVE':
    case 'APPROVED':
    case 'SUCCESS':
      return 'success';
    case 'WARNING':
    case 'REQUEST_CHANGES':
    case 'NEED_CHANGES':
      return 'warning';
    case 'ERROR':
    case 'REJECT':
      return 'error';
    case 'DOSSIER':
    case 'ESTIMATE':
    case 'TASK':
    case 'KPI':
    case 'SYSTEM':
    case 'CHAT':
    default:
      return 'info';
  }
}

export function mapBackendToAppNotification(
  item: NotificationItem,
): AppNotification {
  return {
    id: item.id,
    title: item.title,
    message: item.content,
    type: mapBackendType(item.type),
    read: item.isRead,
    createdAt: item.createdAt,
    actionUrl: item.linkUrl,
    metadata: item.metadata,
  };
}
