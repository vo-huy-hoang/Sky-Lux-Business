import '@testing-library/jest-dom';
import React from 'react';
import { screen, fireEvent, waitFor, act } from '@testing-library/react';
import { renderWithProviders } from './test-utils';

jest.mock('@rc-component/util/lib/getScrollBarSize', () => ({
  __esModule: true,
  default: () => 0,
  getTargetScrollBarSize: () => ({ width: 0, height: 0 }),
}));

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: jest.fn().mockImplementation((query: string) => ({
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

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

const mockGetSession = jest.fn();
const mockGetPreview = jest.fn();
const mockGetErrors = jest.fn();

jest.mock('@/services/imports.service', () => ({
  importsService: {
    getSession: (...args: any[]) => mockGetSession(...args),
    getPreview: (...args: any[]) => mockGetPreview(...args),
    getErrors: (...args: any[]) => mockGetErrors(...args),
    upload: jest.fn(),
    validateSession: jest.fn(),
    confirm: jest.fn(),
    updateRowStaging: jest.fn(),
  },
}));

import ImportsPage from '@/app/(main)/imports/page';
import { useImportWizardStore } from '@/lib/stores/import-wizard-store';

describe('Ticket 01: ImportsPage 404 Session Recovery', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    act(() => {
      useImportWizardStore.getState().resetSession();
    });
    window.history.replaceState({}, '', '/imports');
  });

  it('recovers cleanly when sessionQuery fails with 404 for a foreign or stale sessionId in URL', async () => {
    window.history.replaceState({}, '', '/imports?sessionId=foreign-session-uuid');

    const notFoundError = Object.assign(new Error('Not Found'), {
      response: {
        status: 404,
        data: {
          message: 'Không tìm thấy phiên nhập dữ liệu với ID: foreign-session-uuid',
        },
      },
    });
    mockGetSession.mockRejectedValue(notFoundError);
    mockGetPreview.mockRejectedValue(notFoundError);

    renderWithProviders(<ImportsPage />);

    await waitFor(() => {
      expect(
        screen.getByText('Không tìm thấy phiên import hoặc bạn không có quyền truy cập'),
      ).toBeInTheDocument();
    });

    // Must not render stale selected file card, preview table, error sidebar, or floating action bar
    expect(screen.queryByText('3. File đã chọn')).not.toBeInTheDocument();
    expect(screen.queryByText('Du_toan_Nhom_ABC_20052025.xlsx')).not.toBeInTheDocument();
    expect(screen.queryByText(/4\. Xem trước dữ liệu dự toán/)).not.toBeInTheDocument();
    expect(screen.queryByText('5. Kết quả kiểm tra')).not.toBeInTheDocument();
    expect(screen.queryByText('Xác nhận import')).not.toBeInTheDocument();

    // Reset button returns cleanly to fresh upload state and clears URL sessionId
    const resetButton = screen.getByRole('button', {
      name: /Tải lên tệp mới|Bắt đầu phiên upload mới|Quay lại tải lên/i,
    });
    fireEvent.click(resetButton);

    await waitFor(() => {
      expect(useImportWizardStore.getState().currentSessionId).toBeNull();
      expect(
        screen.queryByText('Không tìm thấy phiên import hoặc bạn không có quyền truy cập'),
      ).not.toBeInTheDocument();
    });
    expect(window.location.search).toBe('');
    expect(screen.getByText('2. Tải lên file dự toán')).toBeInTheDocument();
  });

  it('shows 404 recovery alert and suppresses stale preview when previewQuery fails with 404', async () => {
    act(() => {
      useImportWizardStore.getState().setCurrentSessionId('stale-preview-uuid');
    });

    mockGetSession.mockResolvedValue({
      id: 'stale-preview-uuid',
      organizationId: 'org-1',
      fileName: 'stale.xlsx',
      fileUrl: 'imports/org-1/stale.xlsx',
      fileSize: 2048,
      status: 'READY_FOR_REVIEW',
      totalRows: 1,
      processedRows: 1,
      validRows: 1,
      errorRows: 0,
      createdAt: '2026-12-03T00:00:00Z',
      updatedAt: '2026-12-03T00:00:00Z',
    });

    mockGetPreview.mockRejectedValue(
      Object.assign(new Error('Not Found'), {
        response: { status: 404 },
      }),
    );

    renderWithProviders(<ImportsPage />);

    await waitFor(() => {
      expect(
        screen.getByText('Không tìm thấy phiên import hoặc bạn không có quyền truy cập'),
      ).toBeInTheDocument();
    });

    expect(screen.queryByText('3. File đã chọn')).not.toBeInTheDocument();
    expect(screen.queryByText(/4\. Xem trước dữ liệu dự toán/)).not.toBeInTheDocument();
    expect(screen.queryByText('Xác nhận import')).not.toBeInTheDocument();

    const resetButton = screen.getByRole('button', {
      name: /Tải lên tệp mới|Bắt đầu phiên upload mới|Quay lại tải lên/i,
    });
    fireEvent.click(resetButton);

    await waitFor(() => {
      expect(useImportWizardStore.getState().currentSessionId).toBeNull();
      expect(
        screen.queryByText('Không tìm thấy phiên import hoặc bạn không có quyền truy cập'),
      ).not.toBeInTheDocument();
    });
  });

  it('renders normal preview when sessionQuery and previewQuery succeed for authorized session', async () => {
    act(() => {
      useImportWizardStore.getState().setCurrentSessionId('valid-own-session');
    });

    mockGetSession.mockResolvedValue({
      id: 'valid-own-session',
      organizationId: 'org-1',
      fileName: 'du-toan-cua-toi.xlsx',
      fileUrl: 'imports/org-1/du-toan-cua-toi.xlsx',
      fileSize: 4096,
      status: 'READY_FOR_REVIEW',
      totalRows: 1,
      processedRows: 1,
      validRows: 1,
      errorRows: 0,
      uploadedBy: 'sales-a',
      createdAt: '2026-12-03T00:00:00Z',
      updatedAt: '2026-12-03T00:00:00Z',
    });

    mockGetPreview.mockResolvedValue({
      data: [
        {
          id: 'row-1',
          sessionId: 'valid-own-session',
          sheetName: 'DỰ TOÁN',
          rowNumber: 1,
          status: 'VALID',
          rawData: {},
          normalizedData: {
            importFormat: 'SKYLUX_CUSTOMER_BUDGET',
            name: 'Tour Hạ Long 2N1Đ',
            customerName: 'Khách hàng Hợp Lệ',
            revenueLines: [],
            costLines: [],
          },
          createdAt: '2026-12-03T00:00:00Z',
          updatedAt: '2026-12-03T00:00:00Z',
        },
      ],
      meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
    });

    renderWithProviders(<ImportsPage />);

    await waitFor(() => {
      expect(screen.getByText('du-toan-cua-toi.xlsx')).toBeInTheDocument();
    });
    expect(
      screen.queryByText('Không tìm thấy phiên import hoặc bạn không có quyền truy cập'),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/4\. Xem trước dữ liệu dự toán/)).toBeInTheDocument();
  });
});
