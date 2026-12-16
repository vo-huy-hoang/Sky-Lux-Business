import React from 'react';
import { App } from 'antd';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  KpiCalculationMode,
  KpiCrmFormula,
  KpiMetric,
  KpiMetricCategory,
  KpiPeriodType,
  KpiResultData,
  KpiTargetSource,
  KpiValueFormat,
} from '@/types/kpi';

const mockUseKpiMe = jest.fn();
const mockUseAllKpis = jest.fn();
const mockUseSalesKpis = jest.fn();
const mockUseTargetEvidence = jest.fn();
const mockRecordManualMutateAsync = jest.fn();
const mockToggleLockMutateAsync = jest.fn();
const mockCompleteTargetMutateAsync = jest.fn();

jest.mock('@/hooks/use-kpis', () => ({
  useKpiMe: (...args: any[]) => mockUseKpiMe(...args),
  useAllKpis: (...args: any[]) => mockUseAllKpis(...args),
  useSalesKpis: (...args: any[]) => mockUseSalesKpis(...args),
  useTargetEvidence: (...args: any[]) => mockUseTargetEvidence(...args),
  useRecordManualKpiActual: () => ({
    mutateAsync: mockRecordManualMutateAsync,
    isPending: false,
  }),
  useToggleKpiResultLock: () => ({
    mutateAsync: mockToggleLockMutateAsync,
    isPending: false,
  }),
  useCompleteKpiTarget: () => ({
    mutateAsync: mockCompleteTargetMutateAsync,
    isPending: false,
  }),
  useDownloadKpiAttachment: () => ({
    mutateAsync: jest.fn(),
    isPending: false,
  }),
  useAssignableUsers: () => ({ data: { data: [] }, isLoading: false }),
  useCreateKpiTarget: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useUpdateKpiTarget: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useKpiMetrics: () => ({ data: { data: [] }, isLoading: false }),
  useCreateKpiMetric: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useUpdateKpiMetric: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

jest.mock('@/hooks/use-master-data', () => ({
  useBusinessLines: () => ({ data: { data: [] }, isLoading: false }),
  useMarketTypes: () => ({ data: { data: [] }, isLoading: false }),
  useSupplierTypes: () => ({ data: { data: [] }, isLoading: false }),
}));

let mockAuthUser: any;
jest.mock('@/lib/stores/auth-store', () => ({
  useAuthStore: (selector: (s: any) => any) =>
    selector({
      user: mockAuthUser,
      hasPermission: (perm: string) =>
        mockAuthUser.permissions.includes('*') || mockAuthUser.permissions.includes(perm),
    }),
}));

import KpiDashboard from '@/app/(main)/kpi/components/KpiDashboard';

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <App>{ui}</App>
    </QueryClientProvider>,
  );
}

const revenueKpi: KpiResultData = {
  target: {
    id: 'target-rev-corp',
    organizationId: 'org-1',
    userId: 'sales-1',
    metricCode: KpiMetric.REVENUE,
    periodType: KpiPeriodType.MONTHLY,
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    targetValue: 300_000_000,
    source: KpiTargetSource.COMPANY_ASSIGNED,
    scopeFilters: { customerTypes: ['COMPANY'] },
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    user: { id: 'sales-1', fullName: 'Phan Thị Thu', email: 'thu@skylux.vn' },
    metricMeta: {
      code: KpiMetric.REVENUE,
      name: 'DOANH THU',
      category: KpiMetricCategory.FINANCIAL,
      unitLabel: 'đ',
      valueFormat: KpiValueFormat.CURRENCY,
      calculationMode: KpiCalculationMode.AUTO_CRM,
      systemFormulaKey: KpiCrmFormula.REVENUE,
      isSystem: true,
      isActive: true,
    },
  },
  actualValue: 120_000_000,
  achievementRate: 40,
  isLocked: false,
};

const manualIdeaKpi: KpiResultData = {
  target: {
    id: 'target-manual-idea',
    organizationId: 'org-1',
    userId: 'sales-1',
    metricCode: 'DONG_GOP_Y_TUONG',
    periodType: KpiPeriodType.MONTHLY,
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    targetValue: 4,
    source: KpiTargetSource.COMPANY_ASSIGNED,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    user: { id: 'sales-1', fullName: 'Phan Thị Thu', email: 'thu@skylux.vn' },
    metricMeta: {
      code: 'DONG_GOP_Y_TUONG',
      name: 'ĐÓNG GÓP Ý TƯỞNG',
      category: KpiMetricCategory.ACTIVITY,
      unitLabel: 'ý tưởng',
      valueFormat: KpiValueFormat.COUNT,
      calculationMode: KpiCalculationMode.MANUAL,
      isSystem: false,
      isActive: true,
    },
  },
  actualValue: 1,
  achievementRate: 25,
  isLocked: false,
};

describe('Tickets 03 & 04: Evidence Drawer & Manager Manual Input / Period Lock UI', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthUser = {
      id: 'ceo-1',
      fullName: 'Nguyễn Viết Trãi',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };
    mockUseKpiMe.mockReturnValue({ data: { data: [revenueKpi] }, isLoading: false, refetch: jest.fn() });
    mockUseAllKpis.mockReturnValue({
      data: { data: [revenueKpi, manualIdeaKpi] },
      isLoading: false,
      refetch: jest.fn(),
    });
    mockUseSalesKpis.mockReturnValue({ data: { data: [] }, isLoading: false, refetch: jest.fn() });
    mockUseTargetEvidence.mockReturnValue({
      data: {
        data: {
          target: revenueKpi.target,
          evidenceType: 'ESTIMATE_DOSSIERS',
          items: [
            {
              kind: 'DOSSIER',
              id: 'dos-1',
              code: 'HS-2026-001',
              name: 'Đoàn FPT Japan',
              customerName: 'Công ty TNHH FPT Software',
              customerType: 'COMPANY',
              status: 'APPROVED',
              approvedAt: '2026-12-05T10:00:00Z',
              createdAt: '2026-12-02T08:00:00Z',
              revenueNet: 120_000_000,
              profit: 30_000_000,
              contributedValue: 120_000_000,
            },
          ],
          summary: {
            totalCount: 1,
            totalValue: 120_000_000,
            recordedActualValue: 120_000_000,
            isLocked: false,
          },
        },
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      },
      isLoading: false,
    });
  });

  it('opens Evidence Drawer when clicking Personal KPI card and displays matching dossiers', async () => {
    renderWithQuery(<KpiDashboard />);

    const card = screen.getByText('DOANH THU');
    fireEvent.click(card);

    expect(await screen.findByText('Hồ sơ & dữ liệu dẫn chứng KPI')).toBeInTheDocument();
    expect(screen.getByText('HS-2026-001')).toBeInTheDocument();
    expect(screen.getByText('Đoàn FPT Japan')).toBeInTheDocument();
    expect(screen.getByText('Công ty TNHH FPT Software')).toBeInTheDocument();
  });

  it('renders +1, manual actual input, and lock toggle on MANUAL KPI rows without opening drawer when clicking actions', async () => {
    mockRecordManualMutateAsync.mockResolvedValue({ data: manualIdeaKpi });
    mockToggleLockMutateAsync.mockResolvedValue({ data: manualIdeaKpi });

    renderWithQuery(<KpiDashboard />);
    fireEvent.click(screen.getByText('Quản lý KPI Nhân viên'));

    const plusOneBtn = await screen.findByRole('button', { name: /\+1/i });
    fireEvent.click(plusOneBtn);

    await waitFor(() => {
      expect(mockRecordManualMutateAsync).toHaveBeenCalledWith({
        targetId: 'target-manual-idea',
        data: { incrementBy: 1 },
      });
    });
    expect(screen.queryByText('Hồ sơ & dữ liệu dẫn chứng KPI')).toBeNull();

    const inputManualBtn = screen.getByRole('button', { name: /nhập số/i });
    fireEvent.click(inputManualBtn);
    expect(await screen.findByText('Cập nhật thực tế KPI thủ công')).toBeInTheDocument();

    const actualInput = screen.getByRole('spinbutton');
    fireEvent.change(actualInput, { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: /cập nhật số/i }));

    await waitFor(() => {
      expect(mockRecordManualMutateAsync).toHaveBeenCalledWith({
        targetId: 'target-manual-idea',
        data: { actualValue: 3 },
      });
    });

    const lockButtons = screen.getAllByRole('button', { name: /chốt số/i });
    fireEvent.click(lockButtons[1]);
    await waitFor(() => {
      expect(mockToggleLockMutateAsync).toHaveBeenCalledWith({
        targetId: 'target-manual-idea',
        isLocked: true,
      });
    });
  });

  it('hides manual input and lock controls from Sales users while preserving Evidence Drawer click', async () => {
    mockAuthUser = {
      id: 'sales-1',
      fullName: 'Phan Thị Thu',
      roles: ['SALES'],
      permissions: ['kpi.view'],
    };
    mockUseKpiMe.mockReturnValue({
      data: { data: [revenueKpi, manualIdeaKpi] },
      isLoading: false,
      refetch: jest.fn(),
    });

    renderWithQuery(<KpiDashboard />);
    expect(screen.queryByRole('button', { name: /\+1/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /chốt số/i })).toBeNull();

    fireEvent.click(screen.getByText('DOANH THU'));
    expect(await screen.findByText('Hồ sơ & dữ liệu dẫn chứng KPI')).toBeInTheDocument();
  });

  it('renders Hoàn tất button on unlocked TASK_DRIVEN KPI card for Sales, submits optional note to CEO, and hides it on AUTO_CRM/locked cards (Ticket 05)', async () => {
    const taskDrivenKpi: KpiResultData = {
      target: {
        id: 'target-task-event',
        organizationId: 'org-1',
        userId: 'sales-1',
        metricCode: 'KET_NOI_SU_KIEN',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 3,
        source: KpiTargetSource.COMPANY_ASSIGNED,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
        user: { id: 'sales-1', fullName: 'Phan Thị Thu', email: 'thu@skylux.vn' },
        metricMeta: {
          code: 'KET_NOI_SU_KIEN',
          name: 'KẾT NỐI SỰ KIỆN',
          category: KpiMetricCategory.ACTIVITY,
          unitLabel: 'sự kiện',
          valueFormat: KpiValueFormat.COUNT,
          calculationMode: KpiCalculationMode.TASK_DRIVEN,
          isSystem: false,
          isActive: true,
        },
      },
      actualValue: 1,
      achievementRate: 33.33,
      isLocked: false,
    };

    mockAuthUser = {
      id: 'sales-1',
      fullName: 'Phan Thị Thu',
      roles: ['SALES'],
      permissions: ['kpi.view'],
    };
    mockUseKpiMe.mockReturnValue({
      data: { data: [revenueKpi, taskDrivenKpi] },
      isLoading: false,
      refetch: jest.fn(),
    });
    mockCompleteTargetMutateAsync.mockResolvedValue({ data: taskDrivenKpi });

    renderWithQuery(<KpiDashboard />);

    const completeButtons = screen.getAllByRole('button', { name: /hoàn tất/i });
    expect(completeButtons).toHaveLength(1);
    const uploadButtons = screen.getAllByRole('button', { name: /tải tệp/i });
    expect(uploadButtons).toHaveLength(1);

    fireEvent.click(completeButtons[0]);
    expect(await screen.findByText('Xác nhận hoàn tất KPI')).toBeInTheDocument();

    const noteInput = screen.getByPlaceholderText(/ví dụ: đã kết nối/i);
    fireEvent.change(noteInput, { target: { value: 'Đã gặp 2 đối tác TA mới' } });
    fireEvent.click(screen.getByRole('button', { name: /xác nhận hoàn tất/i }));

    await waitFor(() => {
      expect(mockCompleteTargetMutateAsync).toHaveBeenCalledWith({
        targetId: 'target-task-event',
        data: {
          incrementBy: 1,
          note: 'Đã gặp 2 đối tác TA mới',
        },
      });
    });
  });

  it('allows direct file staging on TASK_DRIVEN card, passes staged files into KpiCompleteModal, and surfaces Dẫn chứng button with count to CEO', async () => {
    const taskDrivenKpi: KpiResultData = {
      target: {
        id: 'target-task-report',
        organizationId: 'org-1',
        userId: 'sales-1',
        metricCode: 'CHIA_SE_THONG_TIN_CONG_TY',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 3,
        source: KpiTargetSource.COMPANY_ASSIGNED,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
        user: { id: 'sales-1', fullName: 'Phan Thị Thu', email: 'thu@skylux.vn' },
        metricMeta: {
          code: 'CHIA_SE_THONG_TIN_CONG_TY',
          name: 'CHIA SẺ THÔNG TIN CÔNG TY',
          category: KpiMetricCategory.ACTIVITY,
          unitLabel: 'báo cáo',
          valueFormat: KpiValueFormat.COUNT,
          calculationMode: KpiCalculationMode.TASK_DRIVEN,
          isSystem: false,
          isActive: true,
        },
      },
      actualValue: 1,
      achievementRate: 33.33,
      isLocked: false,
      attachmentCount: 2,
    };

    mockAuthUser = {
      id: 'sales-1',
      fullName: 'Phan Thị Thu',
      roles: ['SALES'],
      permissions: ['kpi.view'],
    };
    mockUseKpiMe.mockReturnValue({
      data: { data: [revenueKpi, taskDrivenKpi] },
      isLoading: false,
      refetch: jest.fn(),
    });
    mockCompleteTargetMutateAsync.mockResolvedValue({ data: taskDrivenKpi });

    const { rerender } = renderWithQuery(<KpiDashboard />);

    expect(screen.getByText('2 tệp đã nộp')).toBeInTheDocument();

    const cardFileInput = screen.getByLabelText(
      /chọn tệp báo cáo cho chia sẻ thông tin công ty/i,
    ) as HTMLInputElement;
    const pdf = new File(['%PDF'], 'bao-cao-thang.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(cardFileInput, { target: { files: [pdf] } });

    expect(await screen.findByText('bao-cao-thang.pdf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /tải tệp \(1\)/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^hoàn tất$/i }));
    expect(await screen.findByText('Xác nhận hoàn tất KPI')).toBeInTheDocument();
    expect(screen.getAllByText('bao-cao-thang.pdf').length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole('button', { name: /xác nhận hoàn tất/i }));
    await waitFor(() => {
      expect(mockCompleteTargetMutateAsync).toHaveBeenCalledWith({
        targetId: 'target-task-report',
        data: expect.objectContaining({
          incrementBy: 1,
          files: [expect.objectContaining({ name: 'bao-cao-thang.pdf' })],
        }),
      });
    });

    // After successful submit, card-staged file chip is cleared
    await waitFor(() => {
      expect(screen.queryByText('bao-cao-thang.pdf')).toBeNull();
    });

    // CEO view displays Dẫn chứng (2) button in team table and opens evidence drawer on click
    mockAuthUser = {
      id: 'ceo-1',
      fullName: 'Nguyễn Viết Trãi',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    };
    mockUseKpiMe.mockReturnValue({ data: { data: [] }, isLoading: false, refetch: jest.fn() });
    mockUseAllKpis.mockReturnValue({
      data: { data: [taskDrivenKpi], meta: { total: 1 } },
      isLoading: false,
      refetch: jest.fn(),
    });
    mockUseSalesKpis.mockReturnValue({
      data: { data: [taskDrivenKpi], meta: { total: 1 } },
      isLoading: false,
      refetch: jest.fn(),
    });
    mockUseTargetEvidence.mockReturnValue({
      data: {
        data: {
          target: taskDrivenKpi.target,
          evidenceType: 'TASK_DRIVEN',
          items: [],
          summary: {
            totalCount: 0,
            totalValue: 1,
            recordedActualValue: 1,
            isLocked: false,
          },
        },
        meta: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
      },
      isLoading: false,
      isError: false,
    });

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <App>
          <KpiDashboard />
        </App>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByText('Quản lý KPI Nhân viên'));
    const evidenceBtn = await screen.findByRole('button', { name: /dẫn chứng \(2\)/i });
    fireEvent.click(evidenceBtn);

    expect(await screen.findByText('Hồ sơ & dữ liệu dẫn chứng KPI')).toBeInTheDocument();
  });
});
