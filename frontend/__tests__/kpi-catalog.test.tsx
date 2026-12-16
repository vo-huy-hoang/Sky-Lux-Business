import React from 'react';
import { App } from 'antd';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  KpiCalculationMode,
  KpiMetric,
  KpiMetricCategory,
  KpiMetricDefinition,
  KpiPeriodType,
  KpiResultData,
  KpiTargetSource,
  KpiValueFormat,
} from '@/types/kpi';
import {
  formatKpiMetricValue,
  formatKpiScopeFilterLabels,
  getKpiMetricLabel,
} from '@/lib/kpi-display';

const mockCreateTargetMutateAsync = jest.fn();
const mockUpdateTargetMutateAsync = jest.fn();
const mockCreateMetricMutateAsync = jest.fn();
const mockUpdateMetricMutateAsync = jest.fn();
const mockUseKpiMetrics = jest.fn();
const mockUseAssignableUsers = jest.fn();
const mockUseKpiMe = jest.fn();
const mockUseAllKpis = jest.fn();
const mockUseSalesKpis = jest.fn();

jest.mock('@/hooks/use-kpis', () => ({
  useKpiMetrics: (...args: any[]) => mockUseKpiMetrics(...args),
  useCreateKpiMetric: () => ({
    mutateAsync: mockCreateMetricMutateAsync,
    isPending: false,
  }),
  useUpdateKpiMetric: () => ({
    mutateAsync: mockUpdateMetricMutateAsync,
    isPending: false,
  }),
  useCreateKpiTarget: () => ({
    mutateAsync: mockCreateTargetMutateAsync,
    isPending: false,
  }),
  useUpdateKpiTarget: () => ({
    mutateAsync: mockUpdateTargetMutateAsync,
    isPending: false,
  }),
  useAssignableUsers: (...args: any[]) => mockUseAssignableUsers(...args),
  useKpiMe: (...args: any[]) => mockUseKpiMe(...args),
  useAllKpis: (...args: any[]) => mockUseAllKpis(...args),
  useSalesKpis: (...args: any[]) => mockUseSalesKpis(...args),
  useTargetEvidence: () => ({ data: undefined, isLoading: false }),
  useRecordManualKpiActual: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useToggleKpiResultLock: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useCompleteKpiTarget: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDownloadKpiAttachment: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

jest.mock('@/hooks/use-master-data', () => ({
  useBusinessLines: () => ({
    data: { data: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Tour Doanh nghiệp' }] },
    isLoading: false,
  }),
  useMarketTypes: () => ({
    data: { data: [{ id: '22222222-2222-4222-8222-222222222222', name: 'Inbound' }] },
    isLoading: false,
  }),
  useSupplierTypes: () => ({
    data: { data: [{ id: '33333333-3333-4333-8333-333333333333', name: 'Đối tác TA' }] },
    isLoading: false,
  }),
}));

let authState: any;

jest.mock('@/lib/stores/auth-store', () => ({
  useAuthStore: (selector: (s: any) => any) => selector(authState),
}));

import KpiDashboard from '@/app/main/kpi/components/KpiDashboard';
import KpiTargetModal from '@/components/kpi/KpiTargetModal';
import PersonalKpiGrid from '@/components/kpi/PersonalKpiGrid';

const orgMetrics: KpiMetricDefinition[] = [
  {
    id: 'm-rev',
    organizationId: 'org-1',
    code: 'REVENUE',
    name: 'DOANH THU',
    category: KpiMetricCategory.FINANCIAL,
    unitLabel: 'đ',
    valueFormat: KpiValueFormat.CURRENCY,
    calculationMode: KpiCalculationMode.AUTO_CRM,
    systemFormulaKey: KpiMetric.REVENUE,
    isSystem: true,
    isActive: true,
    sortOrder: 10,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'm-ta',
    organizationId: 'org-1',
    code: 'DOI_TAC_TA',
    name: 'ĐỐI TÁC TA',
    category: KpiMetricCategory.PARTNER_CUSTOMER,
    unitLabel: 'đối tác',
    valueFormat: KpiValueFormat.COUNT,
    calculationMode: KpiCalculationMode.TASK_DRIVEN,
    systemFormulaKey: null,
    isSystem: false,
    isActive: true,
    sortOrder: 50,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'm-inactive',
    organizationId: 'org-1',
    code: 'OLD_EVENT',
    name: 'SỰ KIỆN CŨ',
    category: KpiMetricCategory.ACTIVITY,
    unitLabel: 'sự kiện',
    valueFormat: KpiValueFormat.COUNT,
    calculationMode: KpiCalculationMode.MANUAL,
    systemFormulaKey: null,
    isSystem: false,
    isActive: false,
    sortOrder: 90,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
];

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <App>{ui}</App>
    </QueryClientProvider>,
  );
}

describe('Ticket 01: Dynamic Per-Org KPI Catalog UI & Custom Units', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    authState = {
      user: {
        id: 'ceo-1',
        fullName: 'Nguyễn Viết Trãi',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      },
      hasPermission: () => true,
      isExecutiveAdmin: () => true,
      isSales: () => false,
      isOperator: () => false,
    };
    mockUseKpiMetrics.mockImplementation((includeInactive = false) => ({
      data: {
        data: includeInactive
          ? orgMetrics
          : orgMetrics.filter((m) => m.isActive),
      },
      isLoading: false,
    }));
    mockUseAssignableUsers.mockReturnValue({
      data: { data: [{ id: 'sales-1', fullName: 'Phan Thị Thu', employeeCode: 'NV01' }] },
      isLoading: false,
    });
    mockUseKpiMe.mockReturnValue({ data: { data: [] }, isLoading: false, refetch: jest.fn() });
    mockUseAllKpis.mockReturnValue({ data: { data: [] }, isLoading: false, refetch: jest.fn() });
    mockUseSalesKpis.mockReturnValue({ data: { data: [] }, isLoading: false, refetch: jest.fn() });
  });

  it('formats custom metric labels and unit labels via kpi-display helpers and PersonalKpiGrid', () => {
    const customMeta = orgMetrics[1];
    expect(getKpiMetricLabel('DOI_TAC_TA', customMeta)).toBe('ĐỐI TÁC TA');
    expect(formatKpiMetricValue('DOI_TAC_TA', 12, customMeta)).toBe('12 đối tác');
    expect(getKpiMetricLabel('REVENUE', orgMetrics[0])).toBe('DOANH THU');

    const items: KpiResultData[] = [
      {
        target: {
          id: 't-ta-1',
          organizationId: 'org-1',
          userId: 'sales-1',
          metricCode: 'DOI_TAC_TA',
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 10,
          source: KpiTargetSource.COMPANY_ASSIGNED,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
          metricMeta: customMeta,
        },
        actualValue: 6,
        achievementRate: 60,
      },
    ];

    renderWithQuery(<PersonalKpiGrid items={items} />);
    expect(screen.getByText('ĐỐI TÁC TA')).toBeInTheDocument();
    expect(screen.getByText('6 đối tác')).toBeInTheDocument();
    expect(screen.getByText('10 đối tác')).toBeInTheDocument();
  });

  it('KpiDashboard shows Danh mục loại KPI drawer for CEO/Manager to toggle/create metrics and hides it from Sales', async () => {
    mockUpdateMetricMutateAsync.mockResolvedValue({ data: { ...orgMetrics[1], isActive: false } });

    const { rerender } = renderWithQuery(<KpiDashboard />);

    const catalogBtn = screen.getByRole('button', { name: /danh mục loại kpi/i });
    expect(catalogBtn).toBeInTheDocument();

    fireEvent.click(catalogBtn);
    expect(await screen.findByText('Quản lý danh mục loại KPI')).toBeInTheDocument();
    expect(screen.getByText('DOANH THU')).toBeInTheDocument();
    expect(screen.getByText('ĐỐI TÁC TA')).toBeInTheDocument();
    expect(screen.getByText('SỰ KIỆN CŨ')).toBeInTheDocument();

    const taSwitch = screen.getByRole('switch', { name: /trạng thái đối tác ta/i });
    fireEvent.click(taSwitch);

    await waitFor(() => {
      expect(mockUpdateMetricMutateAsync).toHaveBeenCalledWith({
        id: 'm-ta',
        data: { isActive: false },
      });
    });

    // Sales does not see Danh mục loại KPI button
    authState = {
      user: {
        id: 'sales-1',
        fullName: 'Phan Thị Thu',
        roles: ['SALES'],
        permissions: ['kpi.view', 'kpi.manage'],
      },
      hasPermission: (perm: string) => ['kpi.view', 'kpi.manage'].includes(perm),
      isExecutiveAdmin: () => false,
      isSales: () => true,
      isOperator: () => false,
    };

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <App>
          <KpiDashboard />
        </App>
      </QueryClientProvider>,
    );
    expect(screen.queryByRole('button', { name: /danh mục loại kpi/i })).toBeNull();
  });

  it('KpiTargetModal displays grouped active metrics and lets CEO inline-create a new custom KPI type from dropdown footer', async () => {
    mockCreateMetricMutateAsync.mockResolvedValue({
      data: {
        id: 'm-event-new',
        organizationId: 'org-1',
        code: 'KET_NOI_SU_KIEN',
        name: 'KẾT NỐI SỰ KIỆN',
        category: KpiMetricCategory.ACTIVITY,
        unitLabel: 'sự kiện',
        valueFormat: KpiValueFormat.COUNT,
        calculationMode: KpiCalculationMode.TASK_DRIVEN,
        isSystem: false,
        isActive: true,
        sortOrder: 100,
      },
    });

    renderWithQuery(
      <KpiTargetModal
        open
        mode="manager"
        currentUserId="ceo-1"
        onCancel={jest.fn()}
      />,
    );

    const metricSelect = screen.getByRole('combobox', { name: /loại kpi/i });
    fireEvent.mouseDown(metricSelect);

    expect(await screen.findByText('Tài chính & Hồ sơ')).toBeInTheDocument();
    expect(screen.getByText('Khách hàng & Đối tác')).toBeInTheDocument();
    expect(screen.getByText('DOANH THU')).toBeInTheDocument();
    expect(screen.getByText('ĐỐI TÁC TA')).toBeInTheDocument();
    expect(screen.queryByText('SỰ KIỆN CŨ')).toBeNull();

    const quickAddBtn = screen.getByRole('button', { name: /thêm loại kpi mới/i });
    fireEvent.click(quickAddBtn);

    const nameInput = await screen.findByPlaceholderText(/vd: đối tác ta/i);
    fireEvent.change(nameInput, { target: { value: 'KẾT NỐI SỰ KIỆN' } });

    const unitInput = screen.getByPlaceholderText(/vd: đối tác, sự kiện, lần/i);
    fireEvent.change(unitInput, { target: { value: 'sự kiện' } });

    expect(screen.queryByText(/mô tả ngắn/i)).toBeNull();
    expect(screen.queryByText(/thứ tự hiển thị/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /lưu loại kpi/i }));

    await waitFor(() => {
      expect(mockCreateMetricMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'KẾT NỐI SỰ KIỆN',
          unitLabel: 'sự kiện',
        }),
      );
    });
    expect(mockCreateMetricMutateAsync.mock.calls[0][0]).not.toHaveProperty(
      'description',
    );
    expect(mockCreateMetricMutateAsync.mock.calls[0][0]).not.toHaveProperty(
      'sortOrder',
    );
  });

  it('supports scopeFilters segment labels on PersonalKpiGrid and submitting scoped filters in KpiTargetModal (Ticket 02)', async () => {
    expect(
      formatKpiScopeFilterLabels({
        customerTypes: ['COMPANY', 'INDIVIDUAL'],
      }),
    ).toEqual(['Khách doanh nghiệp', 'Khách cá nhân / Gia đình']);

    const scopedItem: KpiResultData = {
      target: {
        id: 't-rev-corp',
        organizationId: 'org-1',
        userId: 'sales-1',
        metricCode: 'REVENUE',
        periodType: KpiPeriodType.MONTHLY,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        targetValue: 300_000_000,
        source: KpiTargetSource.COMPANY_ASSIGNED,
        scopeFilters: {
          customerTypes: ['COMPANY'],
          businessLineIds: ['11111111-1111-4111-8111-111111111111'],
        },
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
        metricMeta: orgMetrics[0],
      },
      actualValue: 120_000_000,
      achievementRate: 40,
    };

    const { unmount } = renderWithQuery(<PersonalKpiGrid items={[scopedItem]} />);
    expect(screen.getByText('Khách doanh nghiệp')).toBeInTheDocument();
    expect(screen.getByText('Tour Doanh nghiệp')).toBeInTheDocument();
    unmount();

    // Clearing scopeFilters during edit must send scopeFilters: null so DB filters reset cleanly
    mockUpdateTargetMutateAsync.mockResolvedValue({ id: 't-rev-corp' });
    const editClearedResult = renderWithQuery(
      <KpiTargetModal
        open
        mode="manager"
        currentUserId="ceo-1"
        editingTarget={scopedItem.target}
        onCancel={jest.fn()}
      />,
    );
    const editScopeToggle = await screen.findByText(/phạm vi lọc dữ liệu crm/i);
    // Initial edit panel starts expanded when target has scopeFilters; clear both tags
    expect(editScopeToggle).toBeInTheDocument();
    expect(await screen.findByRole('combobox', { name: /phân khúc khách hàng/i })).toBeInTheDocument();
    const removeButtons = Array.from(
      document.querySelectorAll('.ant-select-selection-item-remove'),
    );
    expect(removeButtons.length).toBe(2);
    removeButtons.forEach((btn) => fireEvent.click(btn));
    fireEvent.click(screen.getByRole('button', { name: /lưu/i }));
    await waitFor(() => {
      expect(mockUpdateTargetMutateAsync).toHaveBeenCalledWith({
        id: 't-rev-corp',
        data: expect.objectContaining({
          scopeFilters: null,
        }),
      });
    });
    editClearedResult.unmount();

    mockCreateTargetMutateAsync.mockResolvedValue({ id: 't-scoped-new' });
    renderWithQuery(
      <KpiTargetModal
        open
        mode="manager"
        currentUserId="ceo-1"
        onCancel={jest.fn()}
      />,
    );

    const userSelect = screen.getByRole('combobox', { name: /nhân viên sales/i });
    fireEvent.mouseDown(userSelect);
    fireEvent.click(screen.getByText('Phan Thị Thu (NV01)'));

    const metricSelect = screen.getByRole('combobox', { name: /loại kpi/i });
    fireEvent.mouseDown(metricSelect);
    fireEvent.click(screen.getByText('DOANH THU'));

    const scopeToggle = await screen.findByText(/phạm vi lọc dữ liệu crm/i);
    fireEvent.click(scopeToggle);

    const segmentSelect = await screen.findByRole('combobox', { name: /phân khúc khách hàng/i });
    fireEvent.mouseDown(segmentSelect);
    fireEvent.click(await screen.findByText('Khách doanh nghiệp'));

    const input = screen.getByPlaceholderText('Nhập giá trị mục tiêu...');
    fireEvent.change(input, { target: { value: '200000000' } });

    fireEvent.click(screen.getByRole('button', { name: /lưu/i }));

    await waitFor(() => {
      expect(mockCreateTargetMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          metricCode: 'REVENUE',
          scopeFilters: expect.objectContaining({
            customerTypes: ['COMPANY'],
          }),
          targetValue: 200_000_000,
        }),
      );
    });
  });
});
