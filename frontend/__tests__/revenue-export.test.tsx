import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp } from 'antd';

jest.mock('@ant-design/icons', () =>
  new Proxy(
    {},
    {
      get: (_target, prop) => (prop === '__esModule' ? true : () => null),
    },
  ),
);

jest.mock('react-chartjs-2', () => ({
  Bar: () => <div data-testid="mock-bar-chart" />,
  Line: () => <div data-testid="mock-line-chart" />,
  Doughnut: () => <div data-testid="mock-doughnut-chart" />,
}));

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
  usePathname: () => '/revenue',
}));

jest.mock('@/components/ceo/RevenueDonutChart', () => ({
  getRevenueDonutSlices: () => [],
  RevenueDonutChart: () => <div data-testid="mock-donut" />,
}));

jest.mock('@/components/reports/FinancialReportingHubNav', () => ({
  FinancialReportingHubNav: () => <div data-testid="mock-hub-nav" />,
}));

jest.mock('@/services/dashboards.service', () => ({
  dashboardsService: {
    getCeoDashboard: jest.fn().mockResolvedValue({
      totalRevenue: 500000000,
      totalProfit: 120000000,
      avgDossierClosingDays: 3.5,
      revenueBreakdown: [{ marketTypeName: 'NỘI ĐỊA', amount: 350000000 }],
      businessLineBreakdown: [{ businessLineName: 'MICE', amount: 500000000 }],
      vipCustomers: [{ customerName: 'Nguyễn Hữu Bắc', spend: 225000000 }],
      supplierBreakdown: [
        {
          supplierId: 'sup-1',
          supplierCode: 'NCC-01',
          supplierName: 'Duy Hải Event',
          amount: 130000000,
          grossAmount: 143000000,
          dossierCount: 2,
          sharePercentage: 42.5,
        },
      ],
    }),
    getCeoMonthlyTrend: jest.fn().mockResolvedValue([
      {
        monthKey: '2026-11',
        label: 'T11',
        totalRevenue: 500000000,
        totalCost: 380000000,
        totalProfit: 120000000,
        approvedDossiers: 5,
      },
    ]),
    getOperatorSalesSummary: jest.fn().mockResolvedValue([
      {
        salesUserId: 'sales-1',
        salesUserName: 'Phan Thị Thu',
        totalDossiers: 6,
        approvedDossiers: 5,
        completedDossiers: 4,
        completionRate: 83,
        totalRevenue: 147000000,
        totalCost: 120000000,
        totalProfit: 27000000,
      },
    ]),
  },
}));

const mockGenerateRevenueOverviewBlob = jest.fn();
jest.mock('@/lib/revenue-overview-export', () => ({
  generateRevenueOverviewBlob: (...args: unknown[]) =>
    mockGenerateRevenueOverviewBlob(...args),
}));

const mockShowPdfPreview = jest.fn();
const mockDownloadNamedReport = jest.fn();
jest.mock('@/lib/report-download', () => {
  const actual = jest.requireActual('@/lib/report-download');
  return {
    ...actual,
    showPdfPreview: (...args: unknown[]) => mockShowPdfPreview(...args),
    downloadNamedReport: (...args: unknown[]) => mockDownloadNamedReport(...args),
  };
});

import RevenuePage from '@/app/(main)/revenue/page';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useFilterStore } from '@/lib/stores/filter-store';

describe('Revenue Page Styled Analytical PDF/Excel Export', () => {
  let queryClient: QueryClient;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    jest.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    useAuthStore.setState({
      user: {
        id: 'ceo-1',
        email: 'ceo@skylux.vn',
        fullName: 'CEO Admin',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      } as any,
      isAuthenticated: true,
      hasHydrated: true,
    });

    useFilterStore.setState({
      dateString: '2026-11-15',
      selectedYear: 2026,
      selectedMonth: 11,
    });

    URL.createObjectURL = jest.fn(() => 'blob:mock-revenue-url');
    URL.revokeObjectURL = jest.fn();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('opens styled PDF preview with full analytical snapshot and offers quick download', async () => {
    const mockBlob = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    mockGenerateRevenueOverviewBlob.mockResolvedValueOnce(mockBlob);

    const previewWindow = {
      document: { write: jest.fn(), close: jest.fn() },
      location: { replace: jest.fn() },
      opener: window,
      closed: false,
      close: jest.fn(),
    } as unknown as Window;
    const openSpy = jest.spyOn(window, 'open').mockReturnValue(previewWindow);

    const mockMessage = {
      loading: jest.fn(),
      success: jest.fn(),
      error: jest.fn(),
      warning: jest.fn(),
    };
    const useAppSpy = jest.spyOn(AntApp, 'useApp').mockReturnValue({
      message: mockMessage as any,
      notification: {} as any,
      modal: {} as any,
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AntApp>
          <RevenuePage />
        </AntApp>
      </QueryClientProvider>,
    );

    const pdfBtn = await screen.findByRole('button', { name: /Xuất PDF/i });
    await waitFor(() => expect(pdfBtn).not.toBeDisabled());
    fireEvent.click(pdfBtn);

    await waitFor(() => {
      expect(mockGenerateRevenueOverviewBlob).toHaveBeenCalledWith(
        'PDF',
        expect.objectContaining({
          periodMonth: '2026-11',
          year: 2026,
          kpis: expect.objectContaining({
            monthRevenue: 500000000,
            monthCost: 380000000,
            monthProfit: 120000000,
            avgDossierClosingDays: 3.5,
          }),
          revenueByMarketType: [{ name: 'NỘI ĐỊA', amount: 350000000 }],
          revenueByBusinessLine: [{ name: 'MICE', amount: 500000000 }],
        }),
      );
    });

    await waitFor(() => {
      expect(previewWindow.opener).toBeNull();
      expect(mockShowPdfPreview).toHaveBeenCalledWith(previewWindow, mockBlob);
      expect(mockMessage.success).toHaveBeenCalled();
      expect(screen.getByRole('button', { name: /Tải PDF đã xuất/i })).toBeInTheDocument();
    });

    openSpy.mockRestore();
    useAppSpy.mockRestore();
  });

  it('warns cleanly when browser blocks the PDF preview popup', async () => {
    const openSpy = jest.spyOn(window, 'open').mockReturnValue(null);
    const mockMessage = {
      loading: jest.fn(),
      success: jest.fn(),
      error: jest.fn(),
      warning: jest.fn(),
    };
    const useAppSpy = jest.spyOn(AntApp, 'useApp').mockReturnValue({
      message: mockMessage as any,
      notification: {} as any,
      modal: {} as any,
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AntApp>
          <RevenuePage />
        </AntApp>
      </QueryClientProvider>,
    );

    const pdfBtn = await screen.findByRole('button', { name: /Xuất PDF/i });
    await waitFor(() => expect(pdfBtn).not.toBeDisabled());
    fireEvent.click(pdfBtn);

    expect(mockMessage.warning).toHaveBeenCalledWith(
      'Vui lòng cho phép mở cửa sổ mới để xem PDF',
    );
    expect(mockGenerateRevenueOverviewBlob).not.toHaveBeenCalled();

    openSpy.mockRestore();
    useAppSpy.mockRestore();
  });

  it('triggers styled multi-sheet Excel download and surfaces errors cleanly', async () => {
    const mockBlob = new Blob(['xlsx-bytes'], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    mockGenerateRevenueOverviewBlob
      .mockResolvedValueOnce(mockBlob)
      .mockRejectedValueOnce(new Error('Không thể dựng bảng tính'));

    const mockMessage = {
      loading: jest.fn(),
      success: jest.fn(),
      error: jest.fn(),
      warning: jest.fn(),
    };
    const useAppSpy = jest.spyOn(AntApp, 'useApp').mockReturnValue({
      message: mockMessage as any,
      notification: {} as any,
      modal: {} as any,
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AntApp>
          <RevenuePage />
        </AntApp>
      </QueryClientProvider>,
    );

    const excelBtn = await screen.findByRole('button', { name: /Xuất Excel/i });
    await waitFor(() => expect(excelBtn).not.toBeDisabled());
    fireEvent.click(excelBtn);

    await waitFor(() => {
      expect(mockGenerateRevenueOverviewBlob).toHaveBeenCalledWith(
        'XLSX',
        expect.objectContaining({
          periodMonth: '2026-11',
          year: 2026,
        }),
      );
      expect(mockDownloadNamedReport).toHaveBeenCalledWith(
        mockBlob,
        'Phan-tich-doanh-thu-chi-phi_Thang-2026-11.xlsx',
      );
    });

    fireEvent.click(excelBtn);

    await waitFor(() => {
      expect(mockMessage.error).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.stringContaining('Không thể dựng bảng tính'),
        }),
      );
    });

    useAppSpy.mockRestore();
  });

  it('disables export buttons when the user lacks report.export permission', async () => {
    useAuthStore.setState({
      user: {
        id: 'viewer-1',
        email: 'viewer@skylux.vn',
        fullName: 'Viewer',
        roles: ['ACCOUNTANT'],
        permissions: ['report.view'],
      } as any,
      isAuthenticated: true,
      hasHydrated: true,
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AntApp>
          <RevenuePage />
        </AntApp>
      </QueryClientProvider>,
    );

    const pdfBtn = await screen.findByRole('button', { name: /Xuất PDF/i });
    const excelBtn = await screen.findByRole('button', { name: /Xuất Excel/i });
    expect(pdfBtn).toBeDisabled();
    expect(excelBtn).toBeDisabled();
  });
});
