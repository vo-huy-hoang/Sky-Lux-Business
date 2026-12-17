import React from 'react';
import { App } from 'antd';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  KpiMetric,
  KpiPeriodType,
  KpiResultData,
  KpiTargetSource,
} from '@/types/kpi';
import { hasPermission } from '@/lib/authorization-policy';

const mockCreateMutateAsync = jest.fn();
const mockUpdateMutateAsync = jest.fn();
const mockUseAssignableUsers = jest.fn();
const mockUseKpiMe = jest.fn();
const mockUseAllKpis = jest.fn();
const mockUseSalesKpis = jest.fn();

jest.mock('@/hooks/use-kpis', () => ({
  useCreateKpiTarget: () => ({
    mutateAsync: mockCreateMutateAsync,
    isPending: false,
  }),
  useUpdateKpiTarget: () => ({
    mutateAsync: mockUpdateMutateAsync,
    isPending: false,
  }),
  useAssignableUsers: (...args: any[]) => mockUseAssignableUsers(...args),
  useKpiMe: (...args: any[]) => mockUseKpiMe(...args),
  useAllKpis: (...args: any[]) => mockUseAllKpis(...args),
  useSalesKpis: (...args: any[]) => mockUseSalesKpis(...args),
  useKpiMetrics: () => ({ data: undefined, isLoading: false }),
  useCreateKpiMetric: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useUpdateKpiMetric: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useTargetEvidence: () => ({ data: undefined, isLoading: false }),
  useRecordManualKpiActual: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useToggleKpiResultLock: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useCompleteKpiTarget: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDownloadKpiAttachment: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

jest.mock('@/hooks/use-tasks', () => ({
  useTasksList: () => ({
    tasks: [],
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
  useTaskDetail: () => ({ task: null, isLoading: false, refetch: jest.fn() }),
  useUpdateTaskStatus: () => ({ mutate: jest.fn(), isPending: false }),
  useCreateTask: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useUpdateChecklistItem: () => ({ mutate: jest.fn(), isPending: false }),
  useDeleteTask: () => ({ mutate: jest.fn(), isPending: false }),
  useUploadTaskAttachments: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDeleteTaskAttachment: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDownloadTaskAttachment: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

jest.mock('@/services/dossiers.service', () => ({
  dossiersService: {
    getDossiers: jest.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 100, total: 0, totalPages: 1 },
    }),
  },
}));

type MockAuth = {
  user: {
    id: string;
    fullName: string;
    roles: string[];
    permissions: string[];
  };
  isSales: () => boolean;
  isOperator: () => boolean;
  isExecutiveAdmin: () => boolean;
  hasPermission: (perm: string) => boolean;
};

let authState: MockAuth;

jest.mock('@/lib/stores/auth-store', () => ({
  useAuthStore: (selector: (s: MockAuth) => any) => selector(authState),
}));

import KpiTargetModal from '@/app/main/kpi/components/KpiTargetModal';
import KpiDashboard from '@/app/main/kpi/components/KpiDashboard';
import TasksPage from '@/app/main/tasks/page';

const salesKpiItems: KpiResultData[] = [
  {
    target: {
      id: 't-company-rev',
      organizationId: 'org-1',
      userId: 'sales-1',
      metricCode: KpiMetric.REVENUE,
      periodType: KpiPeriodType.MONTHLY,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      targetValue: 100_000_000,
      source: KpiTargetSource.COMPANY_ASSIGNED,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    actualValue: 3_468_568,
    achievementRate: 3.47,
  },
  {
    target: {
      id: 't-self-profit',
      organizationId: 'org-1',
      userId: 'sales-1',
      metricCode: KpiMetric.PROFIT,
      periodType: KpiPeriodType.MONTHLY,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      targetValue: 15_000_000,
      source: KpiTargetSource.SELF_SET,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    actualValue: 685_111,
    achievementRate: 4.57,
  },
];

function setSalesAuth(userId = 'sales-1') {
  const perms = ['kpi.view', 'kpi.manage', 'task.manage'];
  authState = {
    user: {
      id: userId,
      fullName: 'Phan Thị Thu',
      roles: ['SALES'],
      permissions: perms,
    },
    isSales: () => true,
    isOperator: () => false,
    isExecutiveAdmin: () => false,
    hasPermission: (p: string) => hasPermission(perms, p),
  };
}

function setCeoAuth() {
  authState = {
    user: {
      id: 'ceo-1',
      fullName: 'Nguyễn Viết Trãi',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    },
    isSales: () => false,
    isOperator: () => false,
    isExecutiveAdmin: () => true,
    hasPermission: () => true,
  };
}

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <App>{ui}</App>
    </QueryClientProvider>,
  );
}

import { resolveKpiPeriodBounds } from '@/lib/kpi-period';

describe('Ticket 03: Personal KPI self-service modal & period bounds', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setSalesAuth();
    mockUseAssignableUsers.mockReturnValue({
      data: {
        data: [
          {
            id: 'sales-1',
            fullName: 'Phan Thị Thu',
            email: 'sm@skyluxtravel.vn',
            employeeCode: 'NV01',
          },
        ],
      },
      isLoading: false,
    });
    mockUseKpiMe.mockReturnValue({
      data: { data: salesKpiItems },
      isLoading: false,
      refetch: jest.fn(),
    });
    mockUseAllKpis.mockReturnValue({
      data: { data: salesKpiItems },
      isLoading: false,
      refetch: jest.fn(),
    });
    mockUseSalesKpis.mockReturnValue({
      data: { data: salesKpiItems },
      isLoading: false,
      refetch: jest.fn(),
    });
  });

  it('KpiTargetModal in self mode hides assignee field, skips /kpis/assignees fetch, and submits exact QUARTERLY bounds for self', async () => {
    mockCreateMutateAsync.mockResolvedValue({ id: 'new-self-q' });
    const onCancel = jest.fn();
    const expectedQuarterly = resolveKpiPeriodBounds(KpiPeriodType.QUARTERLY, new Date());

    renderWithQuery(
      <KpiTargetModal
        open
        mode="self"
        currentUserId="sales-1"
        onCancel={onCancel}
      />,
    );

    expect(screen.queryByText('Nhân viên Sales')).toBeNull();
    expect(mockUseAssignableUsers).toHaveBeenCalledWith(false);

    const metricSelect = screen.getByRole('combobox', { name: /loại kpi/i });
    fireEvent.mouseDown(metricSelect);
    fireEvent.click(screen.getByText('Lợi nhuận'));

    const periodSelect = screen.getByRole('combobox', { name: /chu kỳ/i });
    fireEvent.mouseDown(periodSelect);
    fireEvent.click(screen.getByText('Hàng quý'));

    const input = screen.getByPlaceholderText('Nhập giá trị mục tiêu...');
    fireEvent.change(input, { target: { value: '250000000' } });

    fireEvent.click(screen.getByRole('button', { name: /lưu/i }));

    await waitFor(() => {
      expect(mockCreateMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'sales-1',
          source: KpiTargetSource.SELF_SET,
          metricCode: KpiMetric.PROFIT,
          periodType: KpiPeriodType.QUARTERLY,
          periodStart: expectedQuarterly.periodStart,
          periodEnd: expectedQuarterly.periodEnd,
          targetValue: 250_000_000,
        }),
      );
    });
    expect(onCancel).toHaveBeenCalled();
  });

  it('KpiTargetModal in self mode creates SELF_SET target with YEARLY bounds locked to currentUserId', async () => {
    mockCreateMutateAsync.mockResolvedValue({ id: 'new-self-y' });
    const onCancel = jest.fn();

    renderWithQuery(
      <KpiTargetModal
        open
        mode="self"
        currentUserId="sales-1"
        onCancel={onCancel}
      />,
    );

    expect(mockUseAssignableUsers).toHaveBeenCalledWith(false);
    expect(screen.queryByText('Nhân viên Sales')).toBeNull();

    const metricSelect = screen.getByRole('combobox', { name: /loại kpi/i });
    fireEvent.mouseDown(metricSelect);
    fireEvent.click(screen.getByText('Doanh thu'));

    const periodSelect = screen.getByRole('combobox', { name: /chu kỳ/i });
    fireEvent.mouseDown(periodSelect);
    fireEvent.click(screen.getByText('Hàng năm'));

    const input = screen.getByPlaceholderText('Nhập giá trị mục tiêu...');
    fireEvent.change(input, { target: { value: '500000000' } });

    fireEvent.click(screen.getByRole('button', { name: /lưu/i }));

    await waitFor(() => {
      expect(mockCreateMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'sales-1',
          source: KpiTargetSource.SELF_SET,
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.YEARLY,
          periodStart: expect.stringMatching(/^\d{4}-01-01$/),
          periodEnd: expect.stringMatching(/^\d{4}-12-31$/),
          targetValue: 500_000_000,
        }),
      );
    });
  });

  it('KpiTargetModal in manager mode fetches assignees and submits COMPANY_ASSIGNED target with QUARTERLY bounds', async () => {
    setCeoAuth();
    mockCreateMutateAsync.mockResolvedValue({ id: 'new-ceo-q' });
    const expectedQuarterly = resolveKpiPeriodBounds(KpiPeriodType.QUARTERLY, new Date());

    renderWithQuery(
      <KpiTargetModal
        open
        mode="manager"
        currentUserId="ceo-1"
        onCancel={jest.fn()}
      />,
    );

    expect(mockUseAssignableUsers).toHaveBeenCalledWith(true);
    expect(screen.getByText('Nhân viên Sales')).toBeInTheDocument();

    const userSelect = screen.getByRole('combobox', { name: /nhân viên sales/i });
    fireEvent.mouseDown(userSelect);
    fireEvent.click(screen.getByText('Phan Thị Thu (NV01)'));

    const metricSelect = screen.getByRole('combobox', { name: /loại kpi/i });
    fireEvent.mouseDown(metricSelect);
    fireEvent.click(screen.getByText('Doanh thu'));

    const periodSelect = screen.getByRole('combobox', { name: /chu kỳ/i });
    fireEvent.mouseDown(periodSelect);
    fireEvent.click(screen.getByText('Hàng quý'));

    const input = screen.getByPlaceholderText('Nhập giá trị mục tiêu...');
    fireEvent.change(input, { target: { value: '300000000' } });

    fireEvent.click(screen.getByRole('button', { name: /lưu/i }));

    await waitFor(() => {
      expect(mockCreateMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'sales-1',
          source: KpiTargetSource.COMPANY_ASSIGNED,
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.QUARTERLY,
          periodStart: expectedQuarterly.periodStart,
          periodEnd: expectedQuarterly.periodEnd,
          targetValue: 300_000_000,
        }),
      );
    });
  });

  it('KpiDashboard for Sales exposes "Lập KPI cá nhân", period switcher, edits own SELF_SET via updateMutation, and hides edit on locked targets', async () => {
    setSalesAuth('sales-1');
    mockUpdateMutateAsync.mockResolvedValue({ id: 't-self-profit' });

    renderWithQuery(<KpiDashboard />);

    const selfBtn = screen.getByRole('button', { name: /lập kpi cá nhân/i });
    expect(selfBtn).toBeInTheDocument();

    // Only the unlocked SELF_SET card has Sửa; COMPANY_ASSIGNED card stays read-only
    const editButtons = screen.getAllByRole('button', { name: /sửa/i });
    expect(editButtons).toHaveLength(1);

    fireEvent.click(editButtons[0]);
    expect(screen.getByText('Cập nhật KPI cá nhân')).toBeInTheDocument();
    const input = screen.getByPlaceholderText('Nhập giá trị mục tiêu...');
    fireEvent.change(input, { target: { value: '20000000' } });
    fireEvent.click(screen.getByRole('button', { name: /lưu/i }));

    await waitFor(() => {
      expect(mockUpdateMutateAsync).toHaveBeenCalledWith({
        id: 't-self-profit',
        data: expect.objectContaining({
          userId: 'sales-1',
          source: KpiTargetSource.SELF_SET,
          metricCode: KpiMetric.PROFIT,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 20_000_000,
        }),
      });
    });

    // Period selector triggers quarterly query aligned with backend bounds
    const periodSelect = screen.getByRole('combobox', { name: /chu kỳ/i });
    fireEvent.mouseDown(periodSelect);
    fireEvent.click(screen.getByText('Hàng quý'));

    expect(mockUseKpiMe).toHaveBeenCalledWith(
      expect.objectContaining({
        periodType: KpiPeriodType.QUARTERLY,
        periodStart: expect.stringMatching(/^\d{4}-(01|04|07|10)-01$/),
        periodEnd: expect.stringMatching(/^\d{4}-(03-31|06-30|09-30|12-31)$/),
      }),
      true,
    );
  });

  it('KpiDashboard hides Sửa action when SELF_SET KPI result is locked', () => {
    setSalesAuth('sales-1');
    mockUseKpiMe.mockReturnValue({
      data: {
        data: salesKpiItems.map((item) => ({ ...item, isLocked: true })),
      },
      isLoading: false,
      refetch: jest.fn(),
    });

    renderWithQuery(<KpiDashboard />);
    expect(screen.queryByRole('button', { name: /sửa/i })).toBeNull();
  });

  it('KpiDashboard for CEO edits unlocked COMPANY_ASSIGNED row via updateMutation while hiding Sửa on Sales SELF_SET row', async () => {
    setCeoAuth();
    mockUpdateMutateAsync.mockResolvedValue({ id: 't-company-rev' });

    renderWithQuery(<KpiDashboard />);

    fireEvent.click(screen.getByText('Quản lý KPI Nhân viên'));

    // 2 rows exist in salesKpiItems: COMPANY_ASSIGNED (editable) + Sales SELF_SET (not editable by CEO)
    const editButtons = screen.getAllByRole('button', { name: /sửa/i });
    expect(editButtons).toHaveLength(1);

    fireEvent.click(editButtons[0]);
    const input = screen.getByPlaceholderText('Nhập giá trị mục tiêu...');
    fireEvent.change(input, { target: { value: '150000000' } });
    fireEvent.click(screen.getByRole('button', { name: /lưu/i }));

    await waitFor(() => {
      expect(mockUpdateMutateAsync).toHaveBeenCalledWith({
        id: 't-company-rev',
        data: expect.objectContaining({
          userId: 'sales-1',
          source: KpiTargetSource.COMPANY_ASSIGNED,
          metricCode: KpiMetric.REVENUE,
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 150_000_000,
        }),
      });
    });
  });

  it('keeps TasksPage purely for tasks while KpiDashboard for Sales queries monthly bounds and opens self modal', () => {
    setSalesAuth('sales-1');
    const expectedMonthly = resolveKpiPeriodBounds(KpiPeriodType.MONTHLY);

    const { unmount } = renderWithQuery(<TasksPage />);
    expect(mockUseKpiMe).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /lập kpi cá nhân/i })).toBeNull();
    unmount();

    renderWithQuery(<KpiDashboard />);
    expect(mockUseKpiMe).toHaveBeenCalledWith(
      {
        periodType: KpiPeriodType.MONTHLY,
        periodStart: expectedMonthly.periodStart,
        periodEnd: expectedMonthly.periodEnd,
      },
      true,
    );
    const createBtn = screen.getByRole('button', { name: /lập kpi cá nhân/i });
    expect(createBtn).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /sửa/i })).toHaveLength(1);

    fireEvent.click(createBtn);
    expect(screen.getByText('Lập chỉ tiêu KPI cá nhân')).toBeInTheDocument();
    expect(mockUseAssignableUsers).toHaveBeenLastCalledWith(false);
  });
});
