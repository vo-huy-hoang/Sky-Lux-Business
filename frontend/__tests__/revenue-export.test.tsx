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
      revenueBreakdown: [],
      businessLineBreakdown: [],
      vipCustomers: [],
      supplierBreakdown: [],
    }),
    getCeoMonthlyTrend: jest.fn().mockResolvedValue([]),
    getOperatorSalesSummary: jest.fn().mockResolvedValue([]),
  },
}));

jest.mock('@/services/reports.service', () => ({
  reportsService: {
    exportReport: jest.fn(),
  },
}));

import RevenuePage from '@/app/(main)/revenue/page';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useFilterStore } from '@/lib/stores/filter-store';
import { reportsService } from '@/services/reports.service';

describe('Ticket 05: Revenue Page Real PDF/Excel Export', () => {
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

    URL.createObjectURL = jest.fn(() => 'blob:mock-report-url');
    URL.revokeObjectURL = jest.fn();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('triggers real PDF report export and browser blob download', async () => {
    const mockBlob = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    (reportsService.exportReport as jest.Mock).mockResolvedValueOnce(mockBlob);
    const clickSpy = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    const mockMessage = {
      loading: jest.fn(),
      success: jest.fn(),
      error: jest.fn(),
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
    fireEvent.click(pdfBtn);

    await waitFor(() => {
      expect(reportsService.exportReport).toHaveBeenCalledWith({
        reportType: 'revenue',
        format: 'PDF',
        filters: {
          periodStart: '2026-11-01',
          periodEnd: '2026-11-30',
        },
      });
    });

    await waitFor(() => {
      expect(URL.createObjectURL).toHaveBeenCalledWith(mockBlob);
      expect(clickSpy).toHaveBeenCalled();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-report-url');
      expect(mockMessage.success).toHaveBeenCalled();
    });

    clickSpy.mockRestore();
    useAppSpy.mockRestore();
  });

  it('triggers real Excel report export and surfaces API errors cleanly', async () => {
    const mockBlob = new Blob(['xlsx-bytes'], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    (reportsService.exportReport as jest.Mock)
      .mockResolvedValueOnce(mockBlob)
      .mockRejectedValueOnce(new Error('Export service unavailable'));

    const clickSpy = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    const mockMessage = {
      loading: jest.fn(),
      success: jest.fn(),
      error: jest.fn(),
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
    fireEvent.click(excelBtn);

    await waitFor(() => {
      expect(reportsService.exportReport).toHaveBeenCalledWith({
        reportType: 'revenue',
        format: 'XLSX',
        filters: {
          periodStart: '2026-11-01',
          periodEnd: '2026-11-30',
        },
      });
      expect(clickSpy).toHaveBeenCalled();
    });

    // Second click rejects -> error message shown
    fireEvent.click(excelBtn);

    await waitFor(() => {
      expect(mockMessage.error).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.stringContaining('Export service unavailable'),
        }),
      );
    });

    clickSpy.mockRestore();
    useAppSpy.mockRestore();
  });
});
