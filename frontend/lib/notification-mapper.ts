import { NotificationItem } from '@/types/notification';

export type NotificationDomainType =
  | 'DOSSIER'
  | 'ESTIMATE'
  | 'TASK'
  | 'KPI'
  | 'PAYMENT'
  | 'APPROVAL'
  | 'SYSTEM';

export type NotificationSeverity = 'info' | 'success' | 'warning' | 'error';

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: NotificationSeverity;
  domainType: NotificationDomainType;
  action?: string;
  read: boolean;
  createdAt: string;
  actionUrl?: string;
  metadata?: Record<string, any>;
}

export function mapBackendDomainType(type?: string): NotificationDomainType {
  switch (type?.toUpperCase()) {
    case 'DOSSIER':
      return 'DOSSIER';
    case 'ESTIMATE':
      return 'ESTIMATE';
    case 'TASK':
      return 'TASK';
    case 'KPI':
      return 'KPI';
    case 'PAYMENT':
      return 'PAYMENT';
    case 'APPROVAL':
    case 'APPROVE':
    case 'APPROVED':
    case 'REQUEST_CHANGES':
    case 'NEED_CHANGES':
    case 'REJECT':
      return 'APPROVAL';
    case 'SYSTEM':
    default:
      return 'SYSTEM';
  }
}

export function mapBackendType(
  type?: string,
  action?: string,
): NotificationSeverity {
  const normalizedAction = action?.toUpperCase();
  if (normalizedAction) {
    if (
      ['APPROVE', 'APPROVED', 'COMPLETE', 'COMPLETED'].includes(normalizedAction)
    ) {
      return 'success';
    }
    if (
      [
        'REQUEST_CHANGES',
        'NEED_CHANGES',
        'RETURN_TO_OPERATIONS',
        'EXTENDED',
      ].includes(normalizedAction)
    ) {
      return 'warning';
    }
    if (['REJECT', 'REJECTED', 'CANCEL', 'CANCELLED'].includes(normalizedAction)) {
      return 'error';
    }
  }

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
    case 'PAYMENT':
    case 'APPROVAL':
    case 'SYSTEM':
    default:
      return 'info';
  }
}

export function mapBackendToAppNotification(
  item: NotificationItem,
): AppNotification {
  const rawAction =
    typeof item.metadata?.action === 'string'
      ? item.metadata.action.toUpperCase()
      : undefined;

  return {
    id: item.id,
    title: item.title,
    message: item.content,
    type: mapBackendType(item.type, rawAction),
    domainType: mapBackendDomainType(item.type),
    action: rawAction,
    read: item.isRead,
    createdAt: item.createdAt,
    actionUrl: item.linkUrl,
    metadata: item.metadata,
  };
}
