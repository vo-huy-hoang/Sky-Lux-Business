import {
  mapBackendToAppNotification,
  mapBackendType,
} from '@/lib/notification-mapper';
import { NotificationItem } from '@/types/notification';

describe('notification-mapper (TanStack Query canonical notification mapping)', () => {
  it('maps backend notification types into UI semantic severities', () => {
    expect(mapBackendType('APPROVE')).toBe('success');
    expect(mapBackendType('APPROVED')).toBe('success');
    expect(mapBackendType('SUCCESS')).toBe('success');
    expect(mapBackendType('WARNING')).toBe('warning');
    expect(mapBackendType('REQUEST_CHANGES')).toBe('warning');
    expect(mapBackendType('NEED_CHANGES')).toBe('warning');
    expect(mapBackendType('ERROR')).toBe('error');
    expect(mapBackendType('REJECT')).toBe('error');
    expect(mapBackendType('DOSSIER')).toBe('info');
    expect(mapBackendType('CHAT')).toBe('info');
    expect(mapBackendType(undefined)).toBe('info');
  });

  it('maps backend NotificationItem to AppNotification shape', () => {
    const backendItem: NotificationItem = {
      id: 'b-1',
      organizationId: 'org-1',
      userId: 'u-1',
      title: 'Hồ sơ đã duyệt',
      content: 'Duyệt thành công',
      type: 'APPROVED',
      linkUrl: '/dossiers/1',
      isRead: false,
      metadata: { dossierId: '1' },
      createdAt: '2026-09-04T12:00:00.000Z',
      updatedAt: '2026-09-04T12:00:00.000Z',
    };

    expect(mapBackendToAppNotification(backendItem)).toEqual({
      id: 'b-1',
      title: 'Hồ sơ đã duyệt',
      message: 'Duyệt thành công',
      type: 'success',
      read: false,
      createdAt: '2026-09-04T12:00:00.000Z',
      actionUrl: '/dossiers/1',
      metadata: { dossierId: '1' },
    });
  });
});
