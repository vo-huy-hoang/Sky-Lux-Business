import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { SuperAdminWorkspace } from '@/components/super-admin/SuperAdminWorkspace';
import { MainSidebar } from '@/components/layout/MainSidebar';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useUIStore } from '@/lib/stores/ui-store';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    prefetch: jest.fn(),
  }),
  usePathname: () => '/dashboard',
  useSearchParams: () => new URLSearchParams(),
}));

describe('SuperAdmin & Role Sidebar BrandLogo Synchronization and Sizing', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    jest.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    useUIStore.setState({
      sidebarCollapsed: false,
      notificationsDrawerOpen: false,
    });

    useAuthStore.setState({
      user: {
        id: 'sa-1',
        fullName: 'Super Administrator',
        email: 'superadmin@skylux.vn',
        organizationId: 'org-root',
        employeeCode: 'SA001',
        roles: ['SUPER_ADMIN'],
        permissions: ['*'],
      },
      isAuthenticated: true,
      hasHydrated: true,
    });
  });

  describe('1. SuperAdminWorkspace BrandLogo Synchronization', () => {
    it('renders BrandLogo in full size xl linking to /dashboard when expanded', () => {
      render(
        <App>
          <QueryClientProvider client={queryClient}>
            <SuperAdminWorkspace
              routeMeta={{ title: 'Tổng quan', subtitle: 'Theo dõi hệ thống' }}
              userCtx={{
                roles: ['SUPER_ADMIN'],
                permissions: ['*'],
                isSuperAdmin: true,
              }}
            >
              <div>Dashboard Content</div>
            </SuperAdminWorkspace>
          </QueryClientProvider>
        </App>,
      );

      // Verify BrandLogo link to /dashboard
      const logoLink = screen.getByRole('link', {
        name: /OPTRIP - Nền tảng quản trị và điều hành tour lữ hành/i,
      });
      expect(logoLink).toBeInTheDocument();
      expect(logoLink).toHaveAttribute('href', '/dashboard');

      // Verify official dark theme full logo image with size xl (180x60)
      const logoImg = screen.getByAltText('OPTRIP - Travel Operations Platform');
      expect(logoImg).toBeInTheDocument();
      expect(logoImg.getAttribute('src')).toContain('/brand/optrip-logo-dark.png');
      expect(logoImg).toHaveAttribute('width', '180');
      expect(logoImg).toHaveAttribute('height', '60');
    });

    it('switches to mark variant size md when sidebar is collapsed', () => {
      render(
        <App>
          <QueryClientProvider client={queryClient}>
            <SuperAdminWorkspace
              routeMeta={{ title: 'Tổng quan', subtitle: 'Theo dõi hệ thống' }}
              userCtx={{
                roles: ['SUPER_ADMIN'],
                permissions: ['*'],
                isSuperAdmin: true,
              }}
            >
              <div>Dashboard Content</div>
            </SuperAdminWorkspace>
          </QueryClientProvider>
        </App>,
      );

      // Find and click "Thu gọn" button in SuperAdmin sidebar wrapped in act
      const collapseBtn = screen.getByRole('button', { name: /Thu gọn/i });
      act(() => {
        fireEvent.click(collapseBtn);
      });

      // Verify mark image with 1:1 ratio and size md (38x38)
      const markImg = screen.getByAltText('OPTRIP App Icon');
      expect(markImg).toBeInTheDocument();
      expect(markImg.getAttribute('src')).toContain('/brand/optrip-mark.png');
      expect(markImg).toHaveAttribute('width', '38');
      expect(markImg).toHaveAttribute('height', '38');
      expect(useUIStore.getState().sidebarCollapsed).toBe(true);
    });

    it('syncs external useUIStore.sidebarCollapsed changes back into SuperAdminWorkspace', () => {
      render(
        <App>
          <QueryClientProvider client={queryClient}>
            <SuperAdminWorkspace
              routeMeta={{ title: 'Tổng quan', subtitle: 'Theo dõi hệ thống' }}
              userCtx={{
                roles: ['SUPER_ADMIN'],
                permissions: ['*'],
                isSuperAdmin: true,
              }}
            >
              <div>Dashboard Content</div>
            </SuperAdminWorkspace>
          </QueryClientProvider>
        </App>,
      );

      act(() => {
        useUIStore.getState().setSidebarCollapsed(true);
      });

      const markImg = screen.getByAltText('OPTRIP App Icon');
      expect(markImg).toBeInTheDocument();
    });

    it('derives navigation items from APP_ROUTES for SuperAdmin and respects hideFromNavigationRoles', () => {
      render(
        <App>
          <QueryClientProvider client={queryClient}>
            <SuperAdminWorkspace
              routeMeta={{ title: 'Tổng quan', subtitle: 'Theo dõi hệ thống' }}
              userCtx={{
                roles: ['SUPER_ADMIN'],
                permissions: ['*'],
                isSuperAdmin: true,
              }}
            >
              <div>Dashboard Content</div>
            </SuperAdminWorkspace>
          </QueryClientProvider>
        </App>,
      );

      // Canonical APP_ROUTES labels for SUPER_ADMIN
      expect(screen.getByRole('button', { name: /Bảng điều khiển/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Doanh nghiệp/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Thanh toán/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Báo cáo/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Người dùng & phân quyền/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Cấu hình hệ thống/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Nhật ký hoạt động/i })).toBeInTheDocument();

      // Hidden from navigation for SUPER_ADMIN or placed in footer/account menu
      expect(screen.queryByRole('button', { name: /Nhà cung cấp/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /Hồ sơ cá nhân/i })).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: /Nhật ký hoạt động/i }));
      expect(mockPush).toHaveBeenCalledWith('/audit-logs');
    });
  });

  describe('2. MainSidebar Role Logo Sizing & Alignment', () => {
    it('renders BrandLogo in full size xl for other roles (CEO, Sales, Operator) when expanded', () => {
      useUIStore.setState({ sidebarCollapsed: false });

      render(
        <MainSidebar
          userCtx={{
            roles: ['SALES'],
            permissions: ['dossier.view.own'],
            isSales: true,
            isOperator: false,
            isCeoAdmin: false,
          }}
        />,
      );

      const logoLink = screen.getByRole('link', {
        name: /OPTRIP - Nền tảng quản trị và điều hành tour lữ hành/i,
      });
      expect(logoLink).toHaveAttribute('href', '/dashboard');

      const logoImg = screen.getByAltText('OPTRIP - Travel Operations Platform');
      expect(logoImg).toBeInTheDocument();
      expect(logoImg.getAttribute('src')).toContain('/brand/optrip-logo-dark.png');
      expect(logoImg).toHaveAttribute('width', '180');
      expect(logoImg).toHaveAttribute('height', '60');
    });

    it('renders BrandLogo in mark variant size md for other roles when collapsed', () => {
      render(
        <MainSidebar
          userCtx={{
            roles: ['CEO_ADMIN'],
            permissions: ['*'],
            isSales: false,
            isOperator: false,
            isCeoAdmin: true,
          }}
        />,
      );

      act(() => {
        useUIStore.getState().setSidebarCollapsed(true);
      });

      const markImg = screen.getByAltText('OPTRIP App Icon');
      expect(markImg).toBeInTheDocument();
      expect(markImg.getAttribute('src')).toContain('/brand/optrip-mark.png');
      expect(markImg).toHaveAttribute('width', '38');
      expect(markImg).toHaveAttribute('height', '38');
    });
  });
});
