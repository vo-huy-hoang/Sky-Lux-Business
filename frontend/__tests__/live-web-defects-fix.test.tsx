import '@testing-library/jest-dom';
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { TestProviders } from './test-utils';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useRbacStore } from '@/app/(main)/users/store';
import { apiClient } from '@/lib/api-client';
import { rbacService } from '@/services/rbac.service';
import { usersService } from '@/services/users.service';
import { kpisService } from '@/services/kpis.service';
import { dossiersService } from '@/services/dossiers.service';
import { authService } from '@/services/auth.service';
import { organizationsService } from '@/services/organizations.service';
import { dashboardsService } from '@/services/dashboards.service';

const mockPush = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    prefetch: jest.fn(),
    back: jest.fn(),
  }),
  usePathname: () => '/users',
  useSearchParams: () => new URLSearchParams(),
}));

jest.mock('react-chartjs-2', () => ({
  Bar: () => <div data-testid="mock-bar-chart" />,
  Doughnut: () => <div data-testid="mock-doughnut-chart" />,
}));

jest.mock('@/services/rbac.service', () => ({
  rbacService: {
    getRoles: jest.fn(),
    getPermissions: jest.fn(),
    assignUserRoles: jest.fn(),
  },
}));

jest.mock('@/services/users.service', () => ({
  usersService: {
    getUsers: jest.fn(),
    getCeoUsers: jest.fn(),
    createUser: jest.fn(),
    updateUser: jest.fn(),
    createCeo: jest.fn(),
    updateCeo: jest.fn(),
  },
}));

jest.mock('@/services/organizations.service', () => ({
  organizationsService: {
    listOrganizations: jest.fn(),
  },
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
  },
}));

jest.mock('@/services/dossiers.service', () => ({
  dossiersService: {
    getDossiers: jest.fn(),
    deleteDossier: jest.fn(),
  },
}));

jest.mock('@/services/dashboards.service', () => ({
  dashboardsService: {
    getOperatorSalesSummary: jest.fn(),
    getOperatorMonthlyTrend: jest.fn(),
  },
}));

import UsersPage from '@/app/(main)/users/page';
import UserModal from '@/app/(main)/users/components/UserModal';
import UserRoleModal from '@/app/(main)/users/components/UserRoleModal';
import ProfilePage from '@/app/(main)/profile/page';
import { DossierHeader } from '@/components/dossiers/detail/components/DossierHeader';
import OperatorRevenue from '@/components/operator/OperatorRevenue';

const MOCK_ROLES = [
  { id: 'r-sales', code: 'SALES', name: 'Nhân viên Sales', isSystem: true },
  { id: 'r-op', code: 'OPERATOR', name: 'Điều hành tour', isSystem: true },
  { id: 'r-custom', code: 'CUSTOM_MANAGER', name: 'Quản lý đoàn tùy biến', isSystem: false },
  { id: 'r-sa', code: 'SUPER_ADMIN', name: 'Super Admin', isSystem: true },
];

describe('Live Web Defects Fix Verification', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useRbacStore.getState().closeUserModal();
    useRbacStore.getState().closeUserRoleModal();
    (rbacService.getRoles as jest.Mock).mockResolvedValue(MOCK_ROLES);
    (rbacService.getPermissions as jest.Mock).mockResolvedValue([]);
    (usersService.getUsers as jest.Mock).mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 10, total: 0, totalPages: 1 },
    });
    (usersService.getCeoUsers as jest.Mock).mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 10, total: 0, totalPages: 1 },
    });
    (organizationsService.listOrganizations as jest.Mock).mockResolvedValue([]);
    (kpisService.getKpiMe as jest.Mock).mockResolvedValue({ data: [] });
    (dossiersService.getDossiers as jest.Mock).mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 100, total: 0, totalPages: 1 },
    });
    (dashboardsService.getOperatorSalesSummary as jest.Mock).mockResolvedValue([]);
    (dashboardsService.getOperatorMonthlyTrend as jest.Mock).mockResolvedValue([]);
  });

  describe('Bug 1: Custom roles visible for CEO_ADMIN & SUPER_ADMIN avoids GET /roles on /users', () => {
    it('shows custom tenant roles in UserRoleModal and hides SUPER_ADMIN for CEO_ADMIN', async () => {
      useAuthStore.setState({
        isAuthenticated: true,
        hasHydrated: true,
        user: {
          id: 'ceo-1',
          email: 'ceo@skylux.vn',
          fullName: 'CEO',
          roles: ['CEO_ADMIN'],
          permissions: ['user.manage', 'role.manage'],
          organizationId: 'org-1',
        } as any,
      });

      useRbacStore.setState({
        isUserRoleModalOpen: true,
        selectedUserForRoles: {
          id: 'u-1',
          fullName: 'Nhân viên A',
          employeeCode: 'EMP01',
          email: 'a@skylux.vn',
          roles: [],
        } as any,
        selectedUserRoleIds: [],
      });

      render(
        <TestProviders>
          <UserRoleModal />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByText(/Quản lý đoàn tùy biến/)).toBeInTheDocument();
      });
      expect(screen.getByText(/Nhân viên Sales/)).toBeInTheDocument();
      expect(screen.getByText(/Điều hành tour/)).toBeInTheDocument();
      expect(screen.queryByText(/Super Admin \(SUPER_ADMIN\)/)).not.toBeInTheDocument();
    });

    it('shows custom tenant roles in UserModal select options for CEO_ADMIN', async () => {
      useAuthStore.setState({
        isAuthenticated: true,
        hasHydrated: true,
        user: {
          id: 'ceo-1',
          email: 'ceo@skylux.vn',
          fullName: 'CEO',
          roles: ['CEO_ADMIN'],
          permissions: ['user.manage', 'role.manage'],
          organizationId: 'org-1',
        } as any,
      });

      useRbacStore.setState({
        isUserModalOpen: true,
        editingUser: null,
      });

      render(
        <TestProviders>
          <UserModal />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(rbacService.getRoles).toHaveBeenCalled();
      });

      const roleSelect = screen.getByRole('combobox', { name: /Gán vai trò/i });
      fireEvent.mouseDown(roleSelect);

      await waitFor(() => {
        expect(screen.getByText('Quản lý đoàn tùy biến (CUSTOM_MANAGER)')).toBeInTheDocument();
      });
      expect(screen.queryByText('Super Admin (SUPER_ADMIN)')).not.toBeInTheDocument();
    });

    it('does not call rbacService.getRoles when SUPER_ADMIN opens /users', async () => {
      useAuthStore.setState({
        isAuthenticated: true,
        hasHydrated: true,
        user: {
          id: 'sa-1',
          email: 'super@skylux.vn',
          fullName: 'Super Admin',
          roles: ['SUPER_ADMIN'],
          permissions: [],
        } as any,
      });

      render(
        <TestProviders>
          <UsersPage />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(usersService.getCeoUsers).toHaveBeenCalled();
      });
      expect(rbacService.getRoles).not.toHaveBeenCalled();
    });
  });

  describe('Bug 2: /profile gates kpisService.getKpiMe and dossiersService.getDossiers by permissions', () => {
    it('does NOT call getKpiMe or getDossiers when user lacks kpi.view and dossier.view.* (e.g. SUPER_ADMIN)', async () => {
      useAuthStore.setState({
        isAuthenticated: true,
        hasHydrated: true,
        user: {
          id: 'sa-1',
          email: 'super@skylux.vn',
          fullName: 'Super Admin',
          roles: ['SUPER_ADMIN'],
          permissions: [],
        } as any,
      });
      (authService.getMe as jest.Mock).mockResolvedValue({
        id: 'sa-1',
        email: 'super@skylux.vn',
        fullName: 'Super Admin',
        roles: ['SUPER_ADMIN'],
        permissions: [],
      });

      render(
        <TestProviders>
          <ProfilePage />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(authService.getMe).toHaveBeenCalled();
      });

      expect(kpisService.getKpiMe).not.toHaveBeenCalled();
      expect(dossiersService.getDossiers).not.toHaveBeenCalled();
    });

    it('calls both getKpiMe and getDossiers when SALES has kpi.view and dossier.view.own', async () => {
      useAuthStore.setState({
        isAuthenticated: true,
        hasHydrated: true,
        user: {
          id: 'sales-1',
          email: 'sales@skylux.vn',
          fullName: 'Sales A',
          roles: ['SALES'],
          permissions: ['kpi.view', 'dossier.view.own'],
        } as any,
      });
      (authService.getMe as jest.Mock).mockResolvedValue({
        id: 'sales-1',
        email: 'sales@skylux.vn',
        fullName: 'Sales A',
        roles: ['SALES'],
        permissions: ['kpi.view', 'dossier.view.own'],
      });

      render(
        <TestProviders>
          <ProfilePage />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(kpisService.getKpiMe).toHaveBeenCalled();
        expect(dossiersService.getDossiers).toHaveBeenCalled();
      });
    });
  });

  describe('Bug 4: apiClient extracts JSON error messages from Blob responses (reports export)', () => {
    it('parses JSON message and code out of Blob error responses', async () => {
      const jsonError = JSON.stringify({
        message: 'Không có dữ liệu phù hợp để xuất báo cáo',
        code: 'REPORT_EMPTY',
      });
      const blobPayload = new Blob([jsonError], { type: 'application/json' });

      const originalAdapter = apiClient.defaults.adapter;
      apiClient.defaults.adapter = async (config) => {
        const axiosError: any = new Error('Request failed with status code 400');
        axiosError.config = config;
        axiosError.isAxiosError = true;
        axiosError.response = {
          status: 400,
          statusText: 'Bad Request',
          headers: { 'content-type': 'application/json' },
          data: blobPayload,
          config,
        };
        return Promise.reject(axiosError);
      };

      try {
        await expect(
          apiClient.post('/reports/export', { type: 'REVENUE' }, { responseType: 'blob' }),
        ).rejects.toMatchObject({
          message: 'Không có dữ liệu phù hợp để xuất báo cáo',
          status: 400,
          code: 'REPORT_EMPTY',
        });
      } finally {
        apiClient.defaults.adapter = originalAdapter;
      }
    });
  });

  describe('Bug 5: DossierHeader disables stubbed "Tải file gốc" button', () => {
    it('renders "Tải file gốc" button as disabled like "Xuất PDF"', () => {
      useAuthStore.setState({
        isAuthenticated: true,
        hasHydrated: true,
        user: {
          id: 'ceo-1',
          roles: ['CEO_ADMIN'],
          permissions: ['*'],
        } as any,
      });

      render(
        <TestProviders>
          <DossierHeader
            dossier={{ id: 'dos-1', code: 'HS-001', status: 'DRAFT' }}
            isCeoAdmin={true}
          />
        </TestProviders>,
      );

      const downloadBtn = screen.getByRole('button', { name: /Tải file gốc/i });
      const pdfBtn = screen.getByRole('button', { name: /Xuất PDF/i });
      expect(downloadBtn).toBeDisabled();
      expect(pdfBtn).toBeDisabled();
    });
  });

  describe('Bug 6: OperatorRevenue canonical status labels & CSS token alignment', () => {
    it('uses canonical DOSSIER_STATUS_METADATA labels instead of legacy statusLabels in OperatorRevenue', async () => {
      (dossiersService.getDossiers as jest.Mock).mockResolvedValue({
        data: [
          { id: 'd1', code: 'HS-1', status: 'DRAFT' },
          { id: 'd2', code: 'HS-2', status: 'SUBMITTED' },
          { id: 'd3', code: 'HS-3', status: 'COMPLETED' },
        ],
        meta: { page: 1, pageSize: 100, total: 3, totalPages: 1 },
      });

      render(
        <TestProviders>
          <OperatorRevenue />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByText('Mới nhập')).toBeInTheDocument();
        expect(screen.getByText('Đã gửi duyệt')).toBeInTheDocument();
        expect(screen.getByText('Hoàn thành')).toBeInTheDocument();
      });
      expect(screen.queryByText('Mới tiếp nhận')).not.toBeInTheDocument();
      expect(screen.queryByText('Đã gửi')).not.toBeInTheDocument();
      expect(
        screen.queryAllByText('Hoàn tất').filter((el) => el.tagName !== 'TH' && !el.closest('div[style*="height: 0px"]')),
      ).toHaveLength(0);
    });

    it('references only defined CSS custom properties in ImportPreviewTable and NotificationDrawer', () => {
      const importPreviewSrc = fs.readFileSync(
        path.resolve(__dirname, '../app/(main)/imports/components/ImportPreviewTable.tsx'),
        'utf8',
      );
      const notificationDrawerSrc = fs.readFileSync(
        path.resolve(__dirname, '../components/layout/NotificationDrawer.tsx'),
        'utf8',
      );

      expect(importPreviewSrc).not.toContain('--color-border-secondary');
      expect(notificationDrawerSrc).not.toContain('--color-gold-border');
    });
  });
});
