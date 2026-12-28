import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App as AntdApp } from 'antd';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('@rc-component/util/lib/getScrollBarSize', () => ({
  __esModule: true,
  default: () => 0,
  getTargetScrollBarSize: () => ({ width: 0, height: 0 }),
}));

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: jest.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  })),
});

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
window.ResizeObserver = MockResizeObserver as any;
global.ResizeObserver = MockResizeObserver as any;

const mockUpdateRowStaging = jest.fn();
const mockGetSession = jest.fn();
const mockGetPreview = jest.fn();
const mockGetErrors = jest.fn();

jest.mock('@/services/imports.service', () => ({
  importsService: {
    updateRowStaging: (...args: any[]) => mockUpdateRowStaging(...args),
    getSession: (...args: any[]) => mockGetSession(...args),
    getPreview: (...args: any[]) => mockGetPreview(...args),
    getErrors: (...args: any[]) => mockGetErrors(...args),
    upload: jest.fn(),
    validateSession: jest.fn(),
    confirm: jest.fn(),
  },
}));

import { RowEditModal } from '@/app/(main)/imports/components/RowEditModal';
import { ImportPreviewTable } from '@/app/(main)/imports/components/ImportPreviewTable';
import { useImportFlow } from '@/app/(main)/imports/hooks/useImportFlow';
import { useImportWizardStore } from '@/lib/stores/import-wizard-store';
import { ImportRow, ImportSession, PaginatedImportRowsResponse } from '@/types/import';

function FlowHarness({ onFlowState }: { onFlowState: (val: any) => void }) {
  const flow = useImportFlow();
  React.useEffect(() => {
    onFlowState(flow);
  }, [flow, onFlowState]);
  return (
    <div>
      <span data-testid="session-status">{flow.session?.status || 'NONE'}</span>
      <span data-testid="preview-start">
        {flow.previewData?.data?.[0]?.normalizedData?.startDate || '-'}
      </span>
    </div>
  );
}

describe('Ticket 03: Import Staging DatePicker & Preview Sync', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useImportWizardStore.getState().resetSession();
  });

  const makeQueryClient = () =>
    new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

  it('displays DD/MM/YYYY in RowEditModal DatePickers, validates endDate >= startDate, and submits normalized YYYY-MM-DD', async () => {
    mockUpdateRowStaging.mockResolvedValue({ id: 'row-1', status: 'PENDING' });
    const onSuccess = jest.fn();
    const onClose = jest.fn();

    const row: ImportRow = {
      id: 'row-1',
      sessionId: 'session-1',
      sheetName: 'DỰ TOÁN',
      rowNumber: 1,
      status: 'VALID',
      rawData: {
        __importFormat: 'SKYLUX_CUSTOMER_BUDGET',
        'Tên hồ sơ': 'Tour Đà Nẵng 3N2Đ',
        'Tên khách hàng': 'Công ty ABC',
        'Số điện thoại': '0912345678',
        Email: 'abc@example.com',
        'Loại hình': 'INBOUND',
        'Ngày bắt đầu': '2026-12-01',
        'Ngày kết thúc': '2026-12-03',
      },
      createdAt: '2026-12-02T00:00:00Z',
      updatedAt: '2026-12-02T00:00:00Z',
      normalizedData: {
        importFormat: 'SKYLUX_CUSTOMER_BUDGET',
        name: 'Tour Đà Nẵng 3N2Đ',
        customerName: 'Công ty ABC',
        startDate: '2026-12-01',
        endDate: '2026-12-03',
      },
    };

    const qc = makeQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AntdApp>
          <RowEditModal
            visible={true}
            sessionId="session-1"
            row={row}
            onClose={onClose}
            onSuccess={onSuccess}
          />
        </AntdApp>
      </QueryClientProvider>,
    );

    const startInput = screen.getByPlaceholderText('Chọn hoặc nhập 02/12/2026') as HTMLInputElement;
    const endInput = screen.getByPlaceholderText('Chọn hoặc nhập 15/12/2026') as HTMLInputElement;

    expect(startInput.value).toBe('01/12/2026');
    expect(endInput.value).toBe('03/12/2026');

    // Attempt invalid range: start 15/12/2026, end 02/12/2026 -> blocked
    fireEvent.mouseDown(startInput);
    fireEvent.change(startInput, { target: { value: '15/12/2026' } });
    fireEvent.keyDown(startInput, { key: 'Enter', code: 'Enter' });

    fireEvent.mouseDown(endInput);
    fireEvent.change(endInput, { target: { value: '02/12/2026' } });
    fireEvent.keyDown(endInput, { key: 'Enter', code: 'Enter' });

    fireEvent.click(screen.getByRole('button', { name: /Lưu & kiểm tra lại/i }));

    await waitFor(() => {
      expect(
        screen.getByText('Ngày kết thúc phải sau hoặc bằng Ngày khởi hành'),
      ).toBeInTheDocument();
    });
    expect(mockUpdateRowStaging).not.toHaveBeenCalled();

    // Fix range to valid 02/12/2026 -> 15/12/2026 and submit
    fireEvent.mouseDown(startInput);
    fireEvent.change(startInput, { target: { value: '02/12/2026' } });
    fireEvent.keyDown(startInput, { key: 'Enter', code: 'Enter' });

    fireEvent.mouseDown(endInput);
    fireEvent.change(endInput, { target: { value: '15/12/2026' } });
    fireEvent.keyDown(endInput, { key: 'Enter', code: 'Enter' });

    fireEvent.click(screen.getByRole('button', { name: /Lưu & kiểm tra lại/i }));

    await waitFor(() => {
      expect(mockUpdateRowStaging).toHaveBeenCalledWith(
        'session-1',
        'row-1',
        expect.objectContaining({
          rawData: expect.objectContaining({
            'Ngày bắt đầu': '2026-12-02',
            'Ngày kết thúc': '2026-12-15',
            startDate: '2026-12-02',
            endDate: '2026-12-15',
          }),
        }),
      );
    });
    expect(onSuccess).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('invalidates and refetches preview when session status transitions out of PROCESSING', async () => {
    useImportWizardStore.getState().setCurrentSessionId('sess-transition');

    let latestStatus: ImportSession['status'] = 'PROCESSING';
    let previewCallCount = 0;

    mockGetSession.mockImplementation(async () => ({
      id: 'sess-transition',
      organizationId: 'org-1',
      status: latestStatus,
      totalRows: 1,
      validRows: latestStatus === 'READY_FOR_REVIEW' ? 1 : 0,
      errorRows: 0,
      fileName: 'budget.xlsx',
      createdAt: '2026-12-02T00:00:00Z',
    }));

    mockGetPreview.mockImplementation(async () => {
      previewCallCount += 1;
      return {
        data: [
          {
            id: 'row-1',
            sessionId: 'sess-transition',
            rowNumber: 1,
            status: previewCallCount > 1 ? 'VALID' : 'PENDING',
            rawData: { __importFormat: 'SKYLUX_CUSTOMER_BUDGET' },
            normalizedData: {
              startDate: previewCallCount > 1 ? '2026-12-02' : undefined,
              endDate: previewCallCount > 1 ? '2026-12-15' : undefined,
            },
          },
        ],
        meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
      };
    });

    const qc = makeQueryClient();
    const invalidateSpy = jest.spyOn(qc, 'invalidateQueries');

    let flowHandle: any = null;
    render(
      <QueryClientProvider client={qc}>
        <AntdApp>
          <FlowHarness
            onFlowState={(val) => {
              flowHandle = val;
            }}
          />
        </AntdApp>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('session-status')).toHaveTextContent('PROCESSING');
    });

    latestStatus = 'READY_FOR_REVIEW';
    await flowHandle.refetchSession();

    await waitFor(() => {
      expect(screen.getByTestId('session-status')).toHaveTextContent('READY_FOR_REVIEW');
      expect(invalidateSpy).toHaveBeenCalled();
      expect(screen.getByTestId('preview-start')).toHaveTextContent('2026-12-02');
    });
  });

  it('renders non-blocking MISSING_SCHEDULE_DATE badge cleanly without false duplicate alert, and formats ISO dates as DD/MM/YYYY', () => {
    const qc = makeQueryClient();
    const missingDateSession: ImportSession = {
      id: 'sess-missing-date',
      organizationId: 'org-1',
      status: 'READY_FOR_REVIEW',
      totalRows: 1,
      validRows: 1,
      errorRows: 0,
      processedRows: 1,
      fileName: 'budget.xlsx',
      fileUrl: '/uploads/budget.xlsx',
      fileSize: 1024,
      uploadedBy: 'user-1',
      createdAt: '2026-12-02T00:00:00Z',
      updatedAt: '2026-12-02T00:00:00Z',
      summary: { warningRows: 1 },
    };

    const previewMissingDate: PaginatedImportRowsResponse = {
      data: [
        {
          id: 'row-1',
          sessionId: 'sess-missing-date',
          sheetName: 'DỰ TOÁN',
          rowNumber: 1,
          status: 'VALID',
          createdAt: '2026-12-02T00:00:00Z',
          updatedAt: '2026-12-02T00:00:00Z',
          rawData: {
            __importFormat: 'SKYLUX_CUSTOMER_BUDGET',
            'Tên hồ sơ': 'Tour Phú Quốc',
            'Tên khách hàng': 'Khách A',
          },
          normalizedData: {
            importFormat: 'SKYLUX_CUSTOMER_BUDGET',
            name: 'Tour Phú Quốc',
            customerName: 'Khách A',
            warnings: [
              {
                type: 'MISSING_SCHEDULE_DATE',
                message: 'Chưa trích xuất được ngày khởi hành / kết thúc.',
              },
            ],
            hasWarning: true,
          },
          warnings: [
            {
              type: 'MISSING_SCHEDULE_DATE',
              message: 'Chưa trích xuất được ngày khởi hành / kết thúc.',
            },
          ],
          hasWarning: true,
        },
      ],
      meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
    };

    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <ImportPreviewTable
          session={missingDateSession}
          previewData={previewMissingDate}
          isLoading={false}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('Chưa có ngày lịch trình')).toBeInTheDocument();
    expect(screen.queryByText('Cảnh báo trùng lặp hồ sơ đang hoạt động')).toBeNull();

    // After date entry, preview renders DD/MM/YYYY formatted range and clears badge
    const previewWithDates: PaginatedImportRowsResponse = {
      ...previewMissingDate,
      data: [
        {
          ...previewMissingDate.data[0],
          normalizedData: {
            ...previewMissingDate.data[0].normalizedData,
            startDate: '2026-12-02',
            endDate: '2026-12-15',
            warnings: [],
            hasWarning: false,
          },
          warnings: [],
          hasWarning: false,
        },
      ],
    };

    rerender(
      <QueryClientProvider client={qc}>
        <ImportPreviewTable
          session={{ ...missingDateSession, summary: { warningRows: 0 } }}
          previewData={previewWithDates}
          isLoading={false}
        />
      </QueryClientProvider>,
    );

    expect(screen.queryByText('Chưa có ngày lịch trình')).toBeNull();
    expect(screen.getByText(/02\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByText(/15\/12\/2026/)).toBeInTheDocument();
  });
});
