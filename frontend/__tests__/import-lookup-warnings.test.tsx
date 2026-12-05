import '@testing-library/jest-dom';
import React from 'react';
import { render, screen } from '@testing-library/react';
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

import {
  collectImportRowWarnings,
  getDuplicateWarningCount,
  useImportValidation,
} from '@/app/(main)/imports/hooks/useImportValidation';
import { ImportErrorSidebar } from '@/app/(main)/imports/components/ImportErrorSidebar';
import { ImportPreviewTable } from '@/app/(main)/imports/components/ImportPreviewTable';
import { ImportSession, PaginatedImportRowsResponse } from '@/types/import';

describe('Ticket 03: Preview Lookup Failure Warnings', () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  const baseSession: ImportSession = {
    id: 'session-lookup-warn',
    organizationId: 'org-test',
    fileName: 'Du_Toan_Lookup_Warn.xlsx',
    fileUrl: '/uploads/Du_Toan_Lookup_Warn.xlsx',
    fileSize: 8192,
    status: 'READY_FOR_REVIEW',
    uploadedBy: 'user-1',
    totalRows: 1,
    processedRows: 1,
    validRows: 1,
    errorRows: 0,
    summary: { warningRows: 1 },
    createdAt: '2026-12-05T00:00:00.000Z',
    updatedAt: '2026-12-05T00:00:00.000Z',
  };

  const makePreview = (
    warnings: Array<{ type: any; message: string }>,
  ): PaginatedImportRowsResponse => ({
    data: [
      {
        id: 'row-lookup-1',
        sessionId: 'session-lookup-warn',
        sheetName: 'DỰ TOÁN',
        rowNumber: 1,
        status: 'VALID',
        rawData: {
          'Tên hồ sơ': 'Tour Phú Quốc 4N3Đ',
          'Tên khách hàng': 'Công ty Alpha',
          'Ngày bắt đầu': '2026-12-10',
          'Ngày kết thúc': '2026-12-13',
          __importFormat: 'SKYLUX_CUSTOMER_BUDGET',
          __revenueLines: [
            { description: 'Người lớn', quantity: 10, unitPrice: 5_000_000 },
          ],
          __costLines: [
            {
              description: 'Khách sạn Sunset',
              supplierName: 'Sunset Resort',
              quantity: 5,
              multiplier: 1,
              unitPrice: 2_000_000,
              vatRate: 10,
            },
          ],
        },
        normalizedData: {
          name: 'Tour Phú Quốc 4N3Đ',
          customerName: 'Công ty Alpha',
          startDate: '2026-12-10',
          endDate: '2026-12-13',
          warnings,
          hasWarning: warnings.length > 0,
        },
        warnings,
        hasWarning: warnings.length > 0,
        createdAt: '2026-12-05T00:00:00.000Z',
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
    ],
    meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
  });

  it('collectImportRowWarnings extracts SUPPLIER_LOOKUP_UNAVAILABLE and DUPLICATE_CHECK_UNAVAILABLE without inflating duplicate dossier count', () => {
    const preview = makePreview([
      {
        type: 'SUPPLIER_LOOKUP_UNAVAILABLE',
        message: 'Không thể đối soát danh sách nhà cung cấp hiện có do lỗi truy vấn tạm thời.',
      },
      {
        type: 'DUPLICATE_CHECK_UNAVAILABLE',
        message: 'Không thể kiểm tra trùng lặp với hồ sơ đang hoạt động do lỗi truy vấn tạm thời.',
      },
    ]);

    expect(
      collectImportRowWarnings(preview.data, 'SUPPLIER_LOOKUP_UNAVAILABLE'),
    ).toHaveLength(1);
    expect(
      collectImportRowWarnings(preview.data, 'DUPLICATE_CHECK_UNAVAILABLE'),
    ).toHaveLength(1);
    expect(getDuplicateWarningCount(baseSession, preview.data)).toBe(0);
  });

  it('renders user-visible warning cards in ImportErrorSidebar when lookup warnings exist and hides them when clean', () => {
    const previewWithWarnings = makePreview([
      {
        type: 'SUPPLIER_LOOKUP_UNAVAILABLE',
        message: 'Không thể đối soát danh sách nhà cung cấp hiện có do lỗi truy vấn tạm thời.',
      },
      {
        type: 'DUPLICATE_CHECK_UNAVAILABLE',
        message: 'Không thể kiểm tra trùng lặp với hồ sơ đang hoạt động do lỗi truy vấn tạm thời.',
      },
    ]);

    const { rerender } = render(
      <ImportErrorSidebar
        session={baseSession}
        previewData={previewWithWarnings}
      />,
    );

    expect(
      screen.getByText(/Chưa đối soát được nhà cung cấp \(1 hồ sơ\)/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Không thể đối soát danh sách nhà cung cấp hiện có do lỗi truy vấn tạm thời\./i,
      ),
    ).toBeInTheDocument();

    expect(
      screen.getByText(/Chưa kiểm tra được trùng lặp hồ sơ \(1 hồ sơ\)/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Không thể kiểm tra trùng lặp với hồ sơ đang hoạt động do lỗi truy vấn tạm thời\./i,
      ),
    ).toBeInTheDocument();

    expect(screen.queryByText(/Cảnh báo trùng lặp:/i)).toBeNull();

    const cleanPreview = makePreview([]);
    rerender(
      <ImportErrorSidebar
        session={{ ...baseSession, summary: { warningRows: 0 } }}
        previewData={cleanPreview}
      />,
    );

    expect(
      screen.queryByText(/Chưa đối soát được nhà cung cấp/i),
    ).toBeNull();
    expect(
      screen.queryByText(/Chưa kiểm tra được trùng lặp hồ sơ/i),
    ).toBeNull();
  });

  it('renders lookup warning banner in ImportPreviewTable when lookup warnings exist and hides it when clean', () => {
    const previewWithWarnings = makePreview([
      {
        type: 'SUPPLIER_LOOKUP_UNAVAILABLE',
        message: 'Không thể đối soát danh sách nhà cung cấp hiện có do lỗi truy vấn tạm thời.',
      },
    ]);

    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <ImportPreviewTable
          session={baseSession}
          previewData={previewWithWarnings}
          isLoading={false}
        />
      </QueryClientProvider>,
    );

    expect(
      screen.getByText(/Cảnh báo tra cứu dữ liệu trước khi xác nhận/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Không thể đối soát danh sách nhà cung cấp hiện có do lỗi truy vấn tạm thời\./i,
      ),
    ).toBeInTheDocument();

    const cleanPreview = makePreview([]);
    rerender(
      <QueryClientProvider client={queryClient}>
        <ImportPreviewTable
          session={{ ...baseSession, summary: { warningRows: 0 } }}
          previewData={cleanPreview}
          isLoading={false}
        />
      </QueryClientProvider>,
    );

    expect(
      screen.queryByText(/Cảnh báo tra cứu dữ liệu trước khi xác nhận/i),
    ).toBeNull();
  });

  it('guards useImportValidation against zero-division Infinity/NaN on zero-quantity cost lines missing unitPrice', () => {
    const zeroQtyPreview: PaginatedImportRowsResponse = {
      data: [
        {
          id: 'row-zero-qty',
          sessionId: 'session-zero',
          sheetName: 'DỰ TOÁN',
          rowNumber: 1,
          status: 'VALID',
          rawData: {
            __importFormat: 'SKYLUX_CUSTOMER_BUDGET',
            __revenueLines: [
              { description: 'Người lớn', quantity: 2, unitPrice: 5_000_000 },
            ],
            __costLines: [
              {
                description: 'Phí SL bằng 0',
                quantity: 0,
                multiplier: 1,
                unitPrice: 0,
                sourceAmount: 500_000,
              },
              {
                description: 'Phí HS bằng 0',
                quantity: 2,
                multiplier: 0,
                sourceAmount: 250_000,
              },
            ],
          },
          normalizedData: {
            name: 'Tour Zero Guard',
            importFormat: 'SKYLUX_CUSTOMER_BUDGET',
            revenueLines: [
              { description: 'Người lớn', quantity: 2, unitPrice: 5_000_000 },
            ],
            costLines: [
              {
                description: 'Phí SL bằng 0',
                quantity: 0,
                multiplier: 1,
                unitPrice: 0,
                sourceAmount: 500_000,
              },
              {
                description: 'Phí HS bằng 0',
                quantity: 2,
                multiplier: 0,
                sourceAmount: 250_000,
              },
            ],
          },
          createdAt: '2026-12-05T00:00:00.000Z',
          updatedAt: '2026-12-05T00:00:00.000Z',
        },
      ],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    };

    const Probe = () => {
      const { costs, financialReconciliation } =
        useImportValidation(zeroQtyPreview);
      return (
        <div>
          <span data-testid="cost-0-price">{String(costs[0]?.unitPrice)}</span>
          <span data-testid="cost-0-total">
            {String(costs[0]?.totalAmount)}
          </span>
          <span data-testid="cost-0-status">{costs[0]?.status}</span>
          <span data-testid="cost-1-price">{String(costs[1]?.unitPrice)}</span>
          <span data-testid="recon-cost">
            {String(financialReconciliation?.calculatedCost)}
          </span>
        </div>
      );
    };

    render(<Probe />);
    expect(screen.getByTestId('cost-0-price').textContent).toBe('0');
    expect(screen.getByTestId('cost-0-total').textContent).toBe('0');
    expect(screen.getByTestId('cost-0-status').textContent).toBe('WARNING');
    expect(screen.getByTestId('cost-1-price').textContent).toBe('0');
    expect(screen.getByTestId('recon-cost').textContent).toBe('0');
  });
});
