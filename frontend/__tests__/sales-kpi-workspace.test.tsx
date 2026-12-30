import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { KpiMetric, KpiPeriodType, KpiResultData, KpiTargetSource } from '@/types/kpi';
import { buildKpiEmployeeFilterOptions } from '@/lib/kpi-display';

import { hasPermission } from '@/lib/authorization-policy';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/tasks',
  useSearchParams: () => new URLSearchParams(''),
}));

const mockUseKpiMe = jest.fn();
const mockUseAllKpis = jest.fn();
const mockUseAssignableUsers = jest.fn();
const mockUseOperatorSalesSummary = jest.fn();

jest.mock('@/hooks/use-kpis', () => ({
  useKpiMe: (...args: any[]) => mockUseKpiMe(...args),
  useAllKpis: (...args: any[]) => mockUseAllKpis(...args),
  useAssignableUsers: (...args: any[]) => mockUseAssignableUsers(...args),
  useCreateKpiTarget: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useUpdateKpiTarget: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useKpiMetrics: () => ({ data: undefined, isLoading: false }),
  useCreateKpiMetric: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useUpdateKpiMetric: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useTargetEvidence: () => ({ data: undefined, isLoading: false }),
  useRecordManualKpiActual: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useToggleKpiResultLock: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useCompleteKpiTarget: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDownloadKpiAttachment: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

jest.mock('@/hooks/dashboards', () => ({
  useOperatorSalesSummary: (...args: any[]) => mockUseOperatorSalesSummary(...args),
}));

jest.mock('@/hooks/use-tasks', () => ({
  useTasksList: () => ({
    tasks: [
      {
        id: 'task-sales-1',
        title: 'Gửi báo giá đoàn Tokyo',
        status: 'TODO',
        priority: 'HIGH',
        dueAt: new Date().toISOString(),
      },
    ],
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

type MockAuthState = {
  user: {
    id: string;
    fullName: string;
    roles: string[];
    permissions: string[];
  };
  isOperator: () => boolean;
  isExecutiveAdmin: () => boolean;
  hasPermission: (perm: string) => boolean;
};

let currentAuthState: MockAuthState;

jest.mock('@/lib/stores/auth-store', () => ({
  useAuthStore: (selector: (s: MockAuthState) => any) => selector(currentAuthState),
}));

import KpiPage from '@/app/main/kpi/page';
import TasksPage from '@/app/main/tasks/page';

const sampleMyKpis: KpiResultData[] = [
  {
    target: {
      id: 't-rev-1',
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
      id: 't-profit-self',
      organizationId: 'org-1',
      userId: 'sales-1',
      metricCode: KpiMetric.PROFIT,
      periodType: KpiPeriodType.MONTHLY,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      targetValue: 12_000_000,
      source: KpiTargetSource.SELF_SET,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    actualValue: 685_111,
    achievementRate: 5.71,
  },
];

function createSalesAuth(perms: string[] = ['kpi.manage', 'task.manage']): MockAuthState {
  return {
    user: {
      id: 'sales-1',
      fullName: 'Phan Thị Thu',
      roles: ['SALES'],
      permissions: perms,
    },
    isOperator: () => false,
    isExecutiveAdmin: () => false,
    hasPermission: (perm: string) => hasPermission(perms, perm),
  };
}

function createOperatorAuth(): MockAuthState {
  const perms = ['kpi.view', 'kpi.view.team', 'dashboard.operator', 'task.manage'];
  return {
    user: {
      id: 'op-1',
      fullName: 'Operator',
      roles: ['OPERATOR'],
      permissions: perms,
    },
    isOperator: () => true,
    isExecutiveAdmin: () => false,
    hasPermission: (perm: string) => hasPermission(perms, perm),
  };
}

function createCeoAuth(): MockAuthState {
  return {
    user: {
      id: 'ceo-1',
      fullName: 'Nguyễn Viết Trãi',
      roles: ['CEO_ADMIN'],
      permissions: ['*'],
    },
    isOperator: () => false,
    isExecutiveAdmin: () => true,
    hasPermission: () => true,
  };
}

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('Sales /kpi capability gating & pure /tasks separation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    currentAuthState = createSalesAuth();
    mockUseKpiMe.mockReturnValue({
      data: { data: sampleMyKpis },
      isLoading: false,
      refetch: jest.fn(),
    });
    mockUseAllKpis.mockReturnValue({
      data: { data: [] },
      isLoading: false,
      refetch: jest.fn(),
    });
    mockUseAssignableUsers.mockReturnValue({
      data: {
        data: [
          { id: 'sales-1', fullName: 'Đào Thị Sự', email: 'su@skylux.vn', employeeCode: 'SL01' },
          { id: 'sales-2', fullName: 'Phan Thị Thu', email: 'thu@skylux.vn', employeeCode: 'SL02' },
        ],
      },
      isLoading: false,
    });
    mockUseOperatorSalesSummary.mockReturnValue({
      data: [],
      isLoading: false,
      refetch: jest.fn(),
    });
  });

  it('on /kpi, Sales sees only personal KPI cards with source tags and hides financial hub, team tabs, and Operator ranking', () => {
    currentAuthState = createSalesAuth();

    renderWithQuery(<KpiPage />);

    expect(screen.queryByTestId('financial-reporting-hub-nav')).toBeNull();
    expect(screen.queryByText('Xếp hạng hiệu suất Sales')).toBeNull();
    expect(screen.queryByText('Quản lý KPI Nhân viên')).toBeNull();
    expect(screen.queryByText('KPI Sales')).toBeNull();
    expect(screen.queryByRole('button', { name: /giao kpi mới/i })).toBeNull();
    expect(mockUseOperatorSalesSummary).not.toHaveBeenCalled();
    expect(mockUseAllKpis).toHaveBeenCalledWith(expect.anything(), false);
    expect(mockUseAssignableUsers).toHaveBeenCalledWith(false);

    expect(screen.getByText('Doanh thu')).toBeInTheDocument();
    expect(screen.getByText('Lợi nhuận')).toBeInTheDocument();
    expect(screen.getByText('100.000.000 đ')).toBeInTheDocument();
    expect(screen.getByText('3.468.568 đ')).toBeInTheDocument();
    expect(screen.getByText('Công ty giao')).toBeInTheDocument();
    expect(screen.getByText('Tự lập')).toBeInTheDocument();
  });

  it('on /kpi, Operator sees Quản lý KPI Nhân viên (without duplicate KPI Sales tab) and ranking without FinancialReportingHubNav or Giao KPI mới', () => {
    currentAuthState = createOperatorAuth();

    renderWithQuery(<KpiPage />);

    expect(screen.queryByTestId('financial-reporting-hub-nav')).toBeNull();
    expect(screen.getByText('Quản lý KPI Nhân viên')).toBeInTheDocument();
    expect(screen.queryByText('KPI Sales')).toBeNull();
    expect(screen.getByText('Xếp hạng hiệu suất Sales')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /giao kpi mới/i })).toBeNull();
  });

  it('on /kpi, CEO Admin sees Quản lý KPI Nhân viên with employee filter, resets page 2 -> 1, clears filter, and hides duplicate KPI Sales tab', async () => {
    currentAuthState = createCeoAuth();
    mockUseAllKpis.mockReturnValue({
      data: {
        data: [sampleMyKpis[0]],
        meta: { page: 1, pageSize: 20, total: 25, totalPages: 2 },
      },
      isLoading: false,
      refetch: jest.fn(),
    });

    const { container } = renderWithQuery(<KpiPage />);

    expect(screen.queryByTestId('financial-reporting-hub-nav')).toBeNull();
    expect(screen.getByText('Quản lý KPI Nhân viên')).toBeInTheDocument();
    expect(screen.queryByText('KPI Sales')).toBeNull();
    expect(screen.getByText('Xếp hạng hiệu suất Sales')).toBeInTheDocument();

    // Employee filter is hidden on personal tab
    expect(screen.queryByLabelText('Lọc theo nhân viên')).toBeNull();

    // Switching to "Quản lý KPI Nhân viên" reveals employee filter and loads assignable employees
    fireEvent.click(screen.getByText('Quản lý KPI Nhân viên'));

    const employeeSelect = await screen.findByLabelText('Lọc theo nhân viên');
    expect(employeeSelect).toBeInTheDocument();
    expect(mockUseAssignableUsers).toHaveBeenLastCalledWith(true);

    // Move to page 2 first to prove employee filter resets pagination to page 1
    fireEvent.click(screen.getByTitle('2'));
    await waitFor(() => {
      expect(mockUseAllKpis).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, userId: undefined }),
        true,
      );
    });

    // Selecting an employee passes userId to useAllKpis and resets page back to 1
    fireEvent.mouseDown(employeeSelect);
    fireEvent.click(await screen.findByText('Phan Thị Thu (SL02)'));

    await waitFor(() => {
      expect(mockUseAllKpis).toHaveBeenLastCalledWith(
        expect.objectContaining({
          userId: 'sales-2',
          page: 1,
        }),
        true,
      );
    });

    // Clearing the filter restores userId: undefined (all employees)
    const clearButton = container.querySelector('.ant-select-clear');
    expect(clearButton).not.toBeNull();
    fireEvent.mouseDown(clearButton!);
    fireEvent.click(clearButton!);

    await waitFor(() => {
      expect(mockUseAllKpis).toHaveBeenLastCalledWith(
        expect.objectContaining({
          userId: undefined,
          page: 1,
        }),
        true,
      );
    });
  });

  it('buildKpiEmployeeFilterOptions merges assignees and KPI rows, preserves selected label across empty periods, and sorts Vietnamese names', () => {
    const options = buildKpiEmployeeFilterOptions(
      [
        { id: 'u-2', fullName: 'Phan Thị Thu', email: 'thu@skylux.vn', employeeCode: 'SL02' },
        { id: 'u-1', fullName: 'Đào Thị Sự', email: 'su@skylux.vn', employeeCode: 'SL01' },
      ],
      [
        {
          target: {
            id: 't-old',
            organizationId: 'org-1',
            userId: 'u-3',
            metricCode: KpiMetric.REVENUE,
            periodType: KpiPeriodType.MONTHLY,
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            targetValue: 50_000_000,
            createdAt: '2026-12-01T00:00:00Z',
            updatedAt: '2026-12-01T00:00:00Z',
            user: { id: 'u-3', fullName: 'An Văn Cũ', email: 'cu@skylux.vn' },
          },
          actualValue: 10_000_000,
          achievementRate: 20,
        },
        {
          target: {
            id: 't-dup',
            organizationId: 'org-1',
            userId: 'u-1',
            metricCode: KpiMetric.PROFIT,
            periodType: KpiPeriodType.MONTHLY,
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            targetValue: 10_000_000,
            createdAt: '2026-12-01T00:00:00Z',
            updatedAt: '2026-12-01T00:00:00Z',
            user: { id: 'u-1', fullName: 'Đào Thị Sự', email: 'su@skylux.vn' },
          },
          actualValue: 5_000_000,
          achievementRate: 50,
        },
      ],
      { value: 'u-4', label: 'Bùi Thị Cựu' },
    );

    expect(options).toEqual([
      { value: 'u-3', label: 'An Văn Cũ' },
      { value: 'u-4', label: 'Bùi Thị Cựu' },
      { value: 'u-1', label: 'Đào Thị Sự (SL01)' },
      { value: 'u-2', label: 'Phan Thị Thu (SL02)' },
    ]);
  });

  it('on /tasks, Sales sees pure task workspace without KPI widgets or useKpiMe requests', () => {
    currentAuthState = createSalesAuth();

    renderWithQuery(<TasksPage />);

    expect(screen.queryByTestId('sales-kpi-summary-panel')).toBeNull();
    expect(screen.queryByRole('button', { name: /chỉ tiêu kpi/i })).toBeNull();
    expect(mockUseKpiMe).not.toHaveBeenCalled();
    expect(screen.getAllByText('Gửi báo giá đoàn Tokyo').length).toBeGreaterThan(0);
  });

  it('on /kpi, Sales sees DOSSIER_COUNT and CLOSE_RATE formatting alongside empty fallback cleanly', () => {
    currentAuthState = createSalesAuth();
    mockUseKpiMe.mockReturnValueOnce({
      data: {
        data: [
          {
            target: {
              id: 't-count',
              organizationId: 'org-1',
              userId: 'sales-1',
              metricCode: KpiMetric.DOSSIER_COUNT,
              periodType: KpiPeriodType.QUARTERLY,
              periodStart: '2026-10-01',
              periodEnd: '2026-12-31',
              targetValue: 10,
              source: KpiTargetSource.COMPANY_ASSIGNED,
              createdAt: '2026-10-01T00:00:00Z',
              updatedAt: '2026-10-01T00:00:00Z',
            },
            actualValue: 4,
            achievementRate: 40,
          },
          {
            target: {
              id: 't-rate',
              organizationId: 'org-1',
              userId: 'sales-1',
              metricCode: KpiMetric.CLOSE_RATE,
              periodType: KpiPeriodType.YEARLY,
              periodStart: '2026-01-01',
              periodEnd: '2026-12-31',
              targetValue: 35,
              source: KpiTargetSource.SELF_SET,
              createdAt: '2026-01-01T00:00:00Z',
              updatedAt: '2026-01-01T00:00:00Z',
            },
            actualValue: 25,
            achievementRate: 71.43,
          },
        ],
      },
      isLoading: false,
      refetch: jest.fn(),
    });

    renderWithQuery(<KpiPage />);
    expect(screen.getByText('Số lượng hồ sơ')).toBeInTheDocument();
    expect(screen.getByText('Tỉ lệ chốt')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
    expect(screen.getByText('35%')).toBeInTheDocument();
    expect(screen.getByText('Quý')).toBeInTheDocument();
    expect(screen.getByText('Năm')).toBeInTheDocument();

    mockUseKpiMe.mockReturnValueOnce({
      data: {
        data: [
          {
            ...sampleMyKpis[0],
            actualValue: 0,
            achievementRate: 0,
          },
          {
            ...sampleMyKpis[1],
            actualValue: 12_500_000,
            achievementRate: 104.17,
          },
        ],
      },
      isLoading: false,
      refetch: jest.fn(),
    });
    renderWithQuery(<KpiPage />);
    expect(screen.getByText('Chưa có phát sinh')).toBeInTheDocument();
    expect(screen.getByText('Đạt KPI ✓')).toBeInTheDocument();

    mockUseKpiMe.mockReturnValueOnce({
      data: { data: [] },
      isLoading: false,
      refetch: jest.fn(),
    });
    renderWithQuery(<KpiPage />);
    expect(screen.getByText('Chưa có mục tiêu KPI nào trong kỳ này.')).toBeInTheDocument();
  });
});
