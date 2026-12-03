import { act, renderHook, waitFor } from '@testing-library/react';
import { reportsService, reportTypeLabel } from '@/services/reports.service';
import {
  reportRetry,
  useReport,
  useReportMutations,
  useSavedReports,
} from '@/hooks/use-reports';
import {
  createHookWrapper,
  FakeHttpTransport,
  installFakeHttpTransport,
} from './test-utils';

describe('ReportsService & Hooks (HttpTransport Seam Integration)', () => {
  let transport: FakeHttpTransport;
  let restoreTransport: () => void;

  const params = {
    from: '2026-01-01',
    to: '2026-01-31',
    search: 'Hanoi',
    page: 2,
    pageSize: 25,
  };

  const reportPayload = {
    data: [],
    meta: {
      page: 2,
      pageSize: 25,
      total: 0,
      totalPages: 0,
      summary: { revenue: 0, cost: 0, profit: 0 },
      scope: 'SELF',
    },
  };

  beforeEach(() => {
    const installed = installFakeHttpTransport();
    transport = installed.transport;
    restoreTransport = installed.restore;
  });

  afterEach(() => {
    restoreTransport();
  });

  it('normalizes legacy saved-report payloads and forwards export blob options & AbortSignal', async () => {
    const controller = new AbortController();
    const blob = new Blob(['report'], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    transport
      .on('GET', '/reports', () => ({
        items: [
          {
            id: 'sr-1',
            name: 'Monthly Revenue',
            reportType: 'revenue',
            filters: { from: '2026-01-01' },
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        total: 1,
      }))
      .on('POST', '/reports/export', () => blob);

    const saved = await reportsService.getSaved(
      { page: 1, pageSize: 10 },
      { signal: controller.signal },
    );
    expect(saved.data).toHaveLength(1);
    expect(saved.meta).toEqual({
      page: 1,
      pageSize: 20,
      total: 1,
      totalPages: 1,
    });

    const exported = await reportsService.exportReport(
      {
        reportType: 'revenue',
        format: 'XLSX',
        filters: params,
      },
      { signal: controller.signal },
    );
    expect(exported).toBe(blob);
    expect(transport.post).toHaveBeenCalledWith(
      '/reports/export',
      {
        reportType: 'revenue',
        format: 'XLSX',
        filters: params,
      },
      { signal: controller.signal, responseType: 'blob' },
    );
    expect(reportTypeLabel('sales-performance')).toBe('Hiệu suất Sales');
  });

  it('routes all four report types through useReport and handles retry policy', async () => {
    const { Wrapper } = createHookWrapper({ transport });

    transport
      .on('GET', '/reports/revenue', () => reportPayload)
      .on('GET', '/reports/sales-performance', () => reportPayload)
      .on('GET', '/reports/customer', () => reportPayload)
      .on('GET', '/reports/supplier', () => reportPayload);

    const types = [
      'revenue',
      'sales-performance',
      'customer',
      'supplier',
    ] as const;

    for (const reportType of types) {
      const { result } = renderHook(() => useReport(reportType, params), {
        wrapper: Wrapper,
      });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(result.current.data).toEqual(reportPayload);
      expect(transport.get).toHaveBeenCalledWith(`/reports/${reportType}`, {
        params,
        signal: expect.any(AbortSignal),
      });
    }

    const cancelError = new Error('canceled');
    cancelError.name = 'CanceledError';
    expect(reportRetry(0, cancelError)).toBe(false);
    expect(reportRetry(0, { status: 403 })).toBe(false);
    expect(reportRetry(0, { status: 500 })).toBe(true);
    expect(reportRetry(2, { status: 500 })).toBe(false);
  });

  it('invalidates saved report queries on createSaved and removeSaved mutations', async () => {
    const { Wrapper, queryClient } = createHookWrapper({ transport });
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

    transport
      .on('GET', '/reports', () => ({ data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } }))
      .on('POST', '/reports', ({ data }) => ({
        id: 'sr-new',
        ...(data as Record<string, unknown>),
        createdAt: '',
        updatedAt: '',
      }))
      .on('DELETE', '/reports/sr-new', () => ({ deleted: true }));

    const { result: savedHook } = renderHook(() => useSavedReports(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(savedHook.current.isSuccess).toBe(true));

    const { result: mutationsHook } = renderHook(() => useReportMutations(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      await mutationsHook.current.createSavedMutation.mutateAsync({
        name: 'Q1 Revenue',
        reportType: 'revenue',
      });
    });
    expect(invalidateSpy).toHaveBeenCalled();

    await act(async () => {
      await mutationsHook.current.deleteSavedMutation.mutateAsync('sr-new');
    });
    expect(transport.delete).toHaveBeenCalledWith('/reports/sr-new', {
      signal: undefined,
    });
  });
});
