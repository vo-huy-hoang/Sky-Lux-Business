import {
  mapBackendDomainType,
  mapBackendToAppNotification,
  mapBackendType,
} from '@/lib/notification-mapper';
import { NotificationItem } from '@/types/notification';

describe('notification-mapper (TanStack Query canonical notification mapping)', () => {
  it('maps backend notification types and actions into UI semantic severities and domain types', () => {
    expect(mapBackendType('APPROVE')).toBe('success');
    expect(mapBackendType('APPROVED')).toBe('success');
    expect(mapBackendType('SUCCESS')).toBe('success');
    expect(mapBackendType('WARNING')).toBe('warning');
    expect(mapBackendType('REQUEST_CHANGES')).toBe('warning');
    expect(mapBackendType('NEED_CHANGES')).toBe('warning');
    expect(mapBackendType('ERROR')).toBe('error');
    expect(mapBackendType('REJECT')).toBe('error');
    expect(mapBackendType('DOSSIER')).toBe('info');
    expect(mapBackendType('DOSSIER', 'APPROVE')).toBe('success');
    expect(mapBackendType('DOSSIER', 'REQUEST_CHANGES')).toBe('warning');
    expect(mapBackendType('TASK', 'EXTENDED')).toBe('warning');
    expect(mapBackendType('TASK')).toBe('info');
    expect(mapBackendType(undefined)).toBe('info');

    expect(mapBackendDomainType('DOSSIER')).toBe('DOSSIER');
    expect(mapBackendDomainType('PAYMENT')).toBe('PAYMENT');
    expect(mapBackendDomainType('TASK')).toBe('TASK');
    expect(mapBackendDomainType('KPI')).toBe('KPI');
    expect(mapBackendDomainType('APPROVED')).toBe('APPROVAL');
    expect(mapBackendDomainType(undefined)).toBe('SYSTEM');
  });

  it('maps backend NotificationItem to AppNotification shape preserving domainType and action', () => {
    const backendItem: NotificationItem = {
      id: 'b-1',
      organizationId: 'org-1',
      userId: 'u-1',
      title: 'Hồ sơ đã duyệt',
      content: 'Duyệt thành công',
      type: 'APPROVED',
      linkUrl: '/dossiers/1',
      isRead: false,
      metadata: { dossierId: '1', action: 'APPROVE' },
      createdAt: '2026-09-04T12:00:00.000Z',
      updatedAt: '2026-09-04T12:00:00.000Z',
    };

    expect(mapBackendToAppNotification(backendItem)).toEqual({
      id: 'b-1',
      title: 'Hồ sơ đã duyệt',
      message: 'Duyệt thành công',
      type: 'success',
      domainType: 'APPROVAL',
      action: 'APPROVE',
      read: false,
      createdAt: '2026-09-04T12:00:00.000Z',
      actionUrl: '/dossiers/1',
      metadata: { dossierId: '1', action: 'APPROVE' },
    });
  });
});
