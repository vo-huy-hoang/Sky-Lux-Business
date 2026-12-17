import React from 'react';
import { render, screen } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  KpiMetric,
  KpiPeriodType,
  KpiResultData,
  KpiTargetSource,
} from '@/types/kpi';
import { useAuthStore } from '@/lib/stores/auth-store';
import { authService } from '@/services/auth.service';
import { kpisService } from '@/services/kpis.service';
import { dossiersService } from '@/services/dossiers.service';
import { dashboardsService } from '@/services/dashboards.service';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/profile',
}));

jest.mock('@/services/auth.service', () => ({
  authService: {
    getMe: jest.fn(),
    updateProfile: jest.fn(),
    updateSettings: jest.fn(),
    changePassword: jest.fn(),
  },
}));

jest.mock('@/services/kpis.service', () => ({
  kpisService: {
    getKpiMe: jest.fn(),
    createKpiTarget: jest.fn(),
    updateKpiTarget: jest.fn(),
    getAssignableUsers: jest.fn(),
  },
}));

jest.mock('@/services/dossiers.service', () => ({
  dossiersService: {
    getDossiers: jest.fn(),
  },
}));

jest.mock('@/services/dashboards.service', () => ({
  dashboardsService: {
    getSalesDashboard: jest.fn(),
  },
}));

import ProfilePage from '@/app/(main)/profile/page';

function renderProfile() {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AntApp>
        <ProfilePage />
      </AntApp>
    </QueryClientProvider>,
  );
}

const salesProfile = {
  id: 'sales-1',
  organizationId: 'org-1',
  employeeCode: 'NV01',
  fullName: 'Phan Thị Thu',
  email: 'sm@skyluxtravel.vn',
  roles: ['SALES'],
  permissions: ['kpi.view', 'kpi.manage', 'task.manage', 'dossier.view.own', 'dashboard.sales'],
};

const ceoRevAndProfit: KpiResultData[] = [
  {
    target: {
      id: 't-ceo-rev',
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
      id: 't-ceo-profit',
      organizationId: 'org-1',
      userId: 'sales-1',
      metricCode: KpiMetric.PROFIT,
      periodType: KpiPeriodType.MONTHLY,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      targetValue: 12_000_000,
      source: KpiTargetSource.COMPANY_ASSIGNED,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
    actualValue: 685_111,
    achievementRate: 5.71,
  },
];

describe('Profile Page summary cards (no duplicate KPI detail box)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      isAuthenticated: true,
      hasHydrated: true,
      user: salesProfile as any,
    });
    (authService.getMe as jest.Mock).mockResolvedValue({
      ...salesProfile,
      roles: [{ id: 'r1', code: 'SALES', name: 'Sales' }],
    });
    (dossiersService.getDossiers as jest.Mock).mockResolvedValue({
      data: [],
      meta: { total: 0 },
    });
    (dashboardsService.getSalesDashboard as jest.Mock).mockResolvedValue({
      revenue: 0,
      profit: 0,
      dossiersBreakdown: [],
      tasksBreakdown: [],
    });
  });

  it('omits the redundant personal KPI detail box while showing live dashboard revenue and processed dossiers when no KPI targets exist', async () => {
    (kpisService.getKpiMe as jest.Mock).mockResolvedValue({ data: [] });
    (dashboardsService.getSalesDashboard as jest.Mock).mockResolvedValue({
      revenue: 15_500_000,
      profit: 2_300_000,
      dossiersBreakdown: [
        { status: 'APPROVED', count: 2 },
        { status: 'COMPLETED', count: 1 },
        { status: 'DRAFT', count: 4 },
      ],
      tasksBreakdown: [],
    });

    renderProfile();

    expect(await screen.findByText('Chưa thiết lập mục tiêu')).toBeInTheDocument();
    expect(screen.queryByTestId('profile-kpi-section')).toBeNull();
    expect(screen.queryByRole('button', { name: /lập kpi cá nhân/i })).toBeNull();
    expect(screen.getByText('15.500.000 đ')).toBeInTheDocument();
    expect(screen.getByText('Doanh thu đã duyệt tháng này')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Hồ sơ đã duyệt trong tháng')).toBeInTheDocument();
  });

  it('displays CEO-assigned REVENUE and PROFIT KPI summary without duplicating detail cards', async () => {
    (kpisService.getKpiMe as jest.Mock).mockResolvedValue({ data: ceoRevAndProfit });

    renderProfile();

    expect(await screen.findByText('2 chỉ tiêu đang theo dõi')).toBeInTheDocument();
    expect(screen.queryByTestId('profile-kpi-section')).toBeNull();
    expect(screen.queryByText('Chưa thiết lập mục tiêu')).toBeNull();
    expect(screen.getByText('5%')).toBeInTheDocument();
    expect(screen.getByText('Chỉ tiêu: 100.000.000 đ')).toBeInTheDocument();
    expect(screen.getByText('3.468.568 đ')).toBeInTheDocument();
  });

  it('caps extreme >= 1000% KPI headline as 999%+, falls back to Sales dashboard revenue/dossiers for PROFIT-only targets, and handles non-KPI roles', async () => {
    (kpisService.getKpiMe as jest.Mock).mockResolvedValue({
      data: [
        {
          ...ceoRevAndProfit[1],
          target: { ...ceoRevAndProfit[1].target, targetValue: 5 },
          actualValue: 385_185,
          achievementRate: 7_703_700,
        },
      ],
    });
    (dashboardsService.getSalesDashboard as jest.Mock).mockResolvedValue({
      revenue: 4_200_000,
      profit: 385_185,
      dossiersBreakdown: [{ status: 'APPROVED', count: 1 }],
      tasksBreakdown: [],
    });

    const { unmount } = renderProfile();
    expect(await screen.findByText('999%+')).toBeInTheDocument();
    expect(screen.getByText('4.200.000 đ')).toBeInTheDocument();
    expect(screen.queryByText(/Lợi nhuận mục tiêu/i)).not.toBeInTheDocument();
    expect(screen.getByText('Doanh thu đã duyệt tháng này')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
    unmount();

    useAuthStore.setState({
      isAuthenticated: true,
      hasHydrated: true,
      user: {
        ...salesProfile,
        roles: ['OPERATOR'],
        permissions: ['task.manage', 'dashboard.operator'],
      } as any,
    });
    (authService.getMe as jest.Mock).mockResolvedValue({
      ...salesProfile,
      roles: [{ id: 'r-op', code: 'OPERATOR', name: 'Operator' }],
      permissions: ['task.manage', 'dashboard.operator'],
    });

    renderProfile();
    expect(await screen.findByText('Không gắn KPI cá nhân')).toBeInTheDocument();
    expect(screen.getByText('Chỉ tiêu áp dụng cho Sales')).toBeInTheDocument();
    expect(screen.getByText('Tổng hồ sơ phụ trách')).toBeInTheDocument();
  });
});
