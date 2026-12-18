import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

jest.mock('@/services/imports.service', () => ({
  importsService: {
    updateRowStaging: (...args: any[]) => mockUpdateRowStaging(...args),
  },
}));

import { ImportPreviewTable } from '@/app/(main)/imports/components/ImportPreviewTable';
import { RowEditModal } from '@/app/(main)/imports/components/RowEditModal';
import { ImportSession, PaginatedImportRowsResponse } from '@/types/import';

describe('Ticket 02: Import Preview Customer Contact & Warnings UX', () => {
  const makeQueryClient = () =>
    new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

  const baseSession: ImportSession = {
    id: 'session-contact-ux',
    organizationId: 'org-1',
    fileName: 'Du_Toan_Satguru.xlsx',
    fileUrl: '/uploads/Du_Toan_Satguru.xlsx',
    fileSize: 4096,
    status: 'READY_FOR_REVIEW',
    uploadedBy: 'user-1',
    totalRows: 1,
    processedRows: 1,
    validRows: 1,
    errorRows: 0,
    summary: { warningRows: 1 },
    createdAt: '2026-12-16T00:00:00.000Z',
    updatedAt: '2026-12-16T00:00:00.000Z',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders Email inside the Khách hàng column (not Thời gian khởi hành) and surfaces CUSTOMER_IDENTITY_CONFLICT alert with Edit action', () => {
    const onEditMetadata = jest.fn();
    const previewData: PaginatedImportRowsResponse = {
      data: [
        {
          id: 'row-satguru',
          sessionId: 'session-contact-ux',
          sheetName: 'DỰ TOÁN',
          rowNumber: 1,
          status: 'VALID',
          rawData: {
            'Tên hồ sơ': 'SATGURU',
            'Tên khách hàng': 'Anh Min',
            'Số điện thoại': '',
            Email: 'invoice.vn@satgurutravel.com',
            __importFormat: 'SKYLUX_CUSTOMER_BUDGET',
            __revenueLines: [],
            __costLines: [],
          },
          normalizedData: {
            importFormat: 'SKYLUX_CUSTOMER_BUDGET',
            name: 'SATGURU',
            customerName: 'Anh Min',
            phone: '',
            email: 'invoice.vn@satgurutravel.com',
            startDate: '2026-12-20',
            endDate: '2026-12-22',
            customerStatus: 'NEW_TO_BE_CREATED',
            warnings: [
              {
                type: 'CUSTOMER_IDENTITY_CONFLICT',
                message:
                  'Cảnh báo khách hàng: email đã thuộc khách hàng "SATGURU TRAVEL", nhưng thông tin còn lại không khớp.',
                matchedField: 'email',
                conflictingCustomerNames: ['SATGURU TRAVEL'],
              },
            ],
            hasWarning: true,
          },
          createdAt: '2026-12-16T00:00:00.000Z',
          updatedAt: '2026-12-16T00:00:00.000Z',
        },
      ],
      meta: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
    };

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <AntdApp>
          <ImportPreviewTable
            session={baseSession}
            previewData={previewData}
            onEditMetadata={onEditMetadata}
          />
        </AntdApp>
      </QueryClientProvider>,
    );

    const customerColumn = screen.getByTestId('import-customer-summary-column');
    const departureColumn = screen.getByTestId('import-departure-summary-column');

    expect(customerColumn).toHaveTextContent('Anh Min');
    expect(customerColumn).toHaveTextContent('Chưa có SĐT');
    expect(customerColumn).toHaveTextContent('invoice.vn@satgurutravel.com');
    expect(departureColumn).not.toHaveTextContent('invoice.vn@satgurutravel.com');

    expect(
      screen.getByText(/Cảnh báo xung đột định danh khách hàng/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/email đã thuộc khách hàng "SATGURU TRAVEL"/i),
    ).toBeInTheDocument();

    const editFromAlert = screen.getByRole('button', {
      name: /Sửa thông tin khách/i,
    });
    fireEvent.click(editFromAlert);
    expect(onEditMetadata).toHaveBeenCalledWith(previewData.data[0]);
  });

  it('shows non-blocking MISSING_CUSTOMER_CONTACT alert when both phone and email are missing', () => {
    const previewData: PaginatedImportRowsResponse = {
      data: [
        {
          id: 'row-no-contact',
          sessionId: 'session-contact-ux',
          sheetName: 'DỰ TOÁN',
          rowNumber: 1,
          status: 'VALID',
          rawData: {
            'Tên hồ sơ': 'Tour Không Liên Hệ',
            'Tên khách hàng': 'Khách Mới',
            'Số điện thoại': '',
            Email: '',
            __importFormat: 'SKYLUX_CUSTOMER_BUDGET',
            __revenueLines: [],
            __costLines: [],
          },
          normalizedData: {
            importFormat: 'SKYLUX_CUSTOMER_BUDGET',
            name: 'Tour Không Liên Hệ',
            customerName: 'Khách Mới',
            phone: '',
            email: '',
            customerStatus: 'NEW_TO_BE_CREATED',
            warnings: [
              {
                type: 'MISSING_CUSTOMER_CONTACT',
                message: 'Khách hàng chưa có số điện thoại và email.',
              },
            ],
            hasWarning: true,
          },
          createdAt: '2026-12-16T00:00:00.000Z',
          updatedAt: '2026-12-16T00:00:00.000Z',
        },
      ],
      meta: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
    };

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <AntdApp>
          <ImportPreviewTable session={baseSession} previewData={previewData} />
        </AntdApp>
      </QueryClientProvider>,
    );

    const customerColumn = screen.getByTestId('import-customer-summary-column');
    expect(customerColumn).toHaveTextContent('Chưa có SĐT');
    expect(customerColumn).toHaveTextContent('Chưa có Email');
    expect(
      screen.getByText(/Thiếu thông tin liên hệ khách hàng/i),
    ).toBeInTheDocument();
  });

  it('validates malformed email and currency-like phone in RowEditModal before saving', async () => {
    mockUpdateRowStaging.mockResolvedValue({});
    const onClose = jest.fn();
    const onSuccess = jest.fn();

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <AntdApp>
          <RowEditModal
            visible
            sessionId="session-contact-ux"
            row={{
              id: 'row-edit-1',
              sessionId: 'session-contact-ux',
              sheetName: 'DỰ TOÁN',
              rowNumber: 1,
              status: 'VALID',
              rawData: {
                __importFormat: 'SKYLUX_CUSTOMER_BUDGET',
                'Tên hồ sơ': 'Tour Đà Nẵng',
                'Tên khách hàng': 'Anh Min',
                'Số điện thoại': '',
                Email: '',
              },
              normalizedData: {
                importFormat: 'SKYLUX_CUSTOMER_BUDGET',
                name: 'Tour Đà Nẵng',
                customerName: 'Anh Min',
                phone: '',
                email: '',
              },
              createdAt: '2026-12-16T00:00:00.000Z',
              updatedAt: '2026-12-16T00:00:00.000Z',
            }}
            onClose={onClose}
            onSuccess={onSuccess}
          />
        </AntdApp>
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByPlaceholderText('Ví dụ: 0912345678'), {
      target: { value: '145800000' },
    });
    fireEvent.change(
      screen.getByPlaceholderText('Ví dụ: customer@example.com'),
      { target: { value: 'invalid-email' } },
    );

    fireEvent.click(screen.getByRole('button', { name: /Lưu & kiểm tra lại/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Số điện thoại không đúng định dạng/i),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/Email không đúng định dạng/i),
      ).toBeInTheDocument();
    });
    expect(mockUpdateRowStaging).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText('Ví dụ: 0912345678'), {
      target: { value: '+84 974 231 560' },
    });
    fireEvent.change(
      screen.getByPlaceholderText('Ví dụ: customer@example.com'),
      { target: { value: 'HuyHoangDN2005@Gmail.com' } },
    );

    fireEvent.click(screen.getByRole('button', { name: /Lưu & kiểm tra lại/i }));

    await waitFor(() => {
      expect(mockUpdateRowStaging).toHaveBeenCalledWith(
        'session-contact-ux',
        'row-edit-1',
        expect.objectContaining({
          rawData: expect.objectContaining({
            'Số điện thoại': '0974231560',
            Email: 'huyhoangdn2005@gmail.com',
          }),
        }),
      );
    });
  });
});
