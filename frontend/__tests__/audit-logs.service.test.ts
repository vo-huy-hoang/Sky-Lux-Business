import { renderHook, waitFor } from '@testing-library/react';
import { auditLogsService } from '@/services/audit-logs.service';
import { useAuditLogDetail, useAuditLogs } from '@/hooks/audit-logs';
import {
  createHookWrapper,
  FakeHttpTransport,
  installFakeHttpTransport,
} from './test-utils';

describe('AuditLogsService & Hooks (HttpTransport Seam Integration)', () => {
  const logId = 'audit-log-uuid-123';
  let transport: FakeHttpTransport;
  let restoreTransport: () => void;

  const mockAuditLogItem = {
    id: logId,
    organizationId: 'org-uuid',
    actorUserId: 'user-uuid',
    action: 'CREATE_DOSSIER',
    entityType: 'dossier',
    entityId: 'dossier-uuid-1',
    beforeData: null,
    afterData: { code: 'HS001' },
    ipAddress: '127.0.0.1',
    userAgent: 'Mozilla/5.0',
    requestId: 'req-uuid-1',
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

  it('normalizes legacy { rows, count } audit log envelopes and forwards AbortSignal', async () => {
    const controller = new AbortController();
    transport
      .on('GET', '/audit-logs', () => ({
        rows: [mockAuditLogItem],
        count: 1,
      }))
      .on('GET', `/audit-logs/${logId}`, () => mockAuditLogItem);

    const list = await auditLogsService.getAuditLogs(
      {
        page: 1,
        pageSize: 10,
        action: 'CREATE_DOSSIER',
        entityType: 'dossier',
        search: 'HS001',
      },
      { signal: controller.signal },
    );

    expect(list).toEqual({
      data: [mockAuditLogItem],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    });
    expect(transport.get).toHaveBeenCalledWith('/audit-logs', {
      params: {
        page: 1,
        pageSize: 10,
        action: 'CREATE_DOSSIER',
        entityType: 'dossier',
        search: 'HS001',
      },
      signal: controller.signal,
    });

    const detail = await auditLogsService.getAuditLog(logId, {
      signal: controller.signal,
    });
    expect(detail).toEqual(mockAuditLogItem);
  });

  it('integrates useAuditLogs and useAuditLogDetail through TestProviders', async () => {
    const { Wrapper } = createHookWrapper({ transport });
    transport
      .on('GET', '/audit-logs', () => ({
        data: [mockAuditLogItem],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }))
      .on('GET', `/audit-logs/${logId}`, () => mockAuditLogItem);

    const { result: listHook } = renderHook(
      () => useAuditLogs({ page: 1, pageSize: 20 }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(listHook.current.isSuccess).toBe(true));
    expect(listHook.current.data?.data).toEqual([mockAuditLogItem]);

    const { result: detailHook } = renderHook(() => useAuditLogDetail(logId), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(detailHook.current.isSuccess).toBe(true));
    expect(detailHook.current.data).toEqual(mockAuditLogItem);

    const { result: disabledDetailHook } = renderHook(
      () => useAuditLogDetail(''),
      { wrapper: Wrapper },
    );
    expect(disabledDetailHook.current.fetchStatus).toBe('idle');
  });
});
