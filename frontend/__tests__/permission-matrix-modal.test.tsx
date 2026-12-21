import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import PermissionMatrixModal from '@/app/(main)/users/components/PermissionMatrixModal';
import { useRbacStore } from '@/app/(main)/users/store';
import { useAuthStore } from '@/lib/stores/auth-store';
import { renderWithProviders } from './test-utils';

const mockGetPermissions = jest.fn();
const mockGetRole = jest.fn();
const mockAssignRolePermissions = jest.fn();

jest.mock('@/services/rbac.service', () => ({
  rbacService: {
    getPermissions: (...args: any[]) => mockGetPermissions(...args),
    getRole: (...args: any[]) => mockGetRole(...args),
    assignRolePermissions: (...args: any[]) => mockAssignRolePermissions(...args),
  },
}));

describe('PermissionMatrixModal security boundaries', () => {
  const ceoRole = {
    id: 'role-ceo',
    code: 'CEO_ADMIN',
    name: 'Giám đốc điều hành',
    isSystem: true,
    permissionCount: 2,
    permissions: [],
  } as any;

  const catalog = [
    { id: 'p-role', code: 'role.manage', name: 'Quản lý vai trò', module: 'USER' },
    { id: 'p-dossier', code: 'dossier.view.all', name: 'Xem toàn bộ hồ sơ', module: 'DOSSIER' },
    { id: 'p-cust-edit', code: 'customer.edit', name: 'Thêm / sửa khách hàng', module: 'CUSTOMER' },
    { id: 'p-cust-legacy', code: 'customer.manage', name: 'Quản lý KH (cũ)', module: 'CUSTOMER' },
    { id: 'p-sup-legacy', code: 'supplier.manage', name: 'Quản lý NCC (cũ)', module: 'SUPPLIER' },
    { id: 'p-org', code: 'organization.manage', name: 'Quản lý tổ chức', module: 'ORGANIZATION' },
    { id: 'p-trash-org', code: 'trash.organizations.view', name: 'Xem DN đã xóa', module: 'TRASH' },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetPermissions.mockResolvedValue(catalog);
    mockGetRole.mockResolvedValue({
      ...ceoRole,
      permissions: [catalog[0], catalog[1]],
    });
    mockAssignRolePermissions.mockResolvedValue({ message: 'OK' });

    useRbacStore.setState({
      isPermModalOpen: true,
      selectedRoleForPerms: ceoRole,
      selectedPermCodes: ['role.manage', 'dossier.view.all'],
    });
  });

  it('hides platform-only permissions and keeps role.manage locked when CEO_ADMIN edits CEO_ADMIN role', async () => {
    useAuthStore.setState({
      user: {
        id: 'ceo-user',
        organizationId: 'org-1',
        employeeCode: 'CEO01',
        fullName: 'CEO Admin',
        email: 'ceo@example.com',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      } as any,
      isAuthenticated: true,
      hasHydrated: true,
    });

    renderWithProviders(<PermissionMatrixModal />);

    await waitFor(() => {
      expect(screen.getByText('role.manage')).toBeInTheDocument();
    });

    expect(screen.queryByText('organization.manage')).not.toBeInTheDocument();
    expect(screen.queryByText('trash.organizations.view')).not.toBeInTheDocument();
    expect(screen.queryByText('customer.manage')).not.toBeInTheDocument();
    expect(screen.queryByText('supplier.manage')).not.toBeInTheDocument();
    expect(screen.getByText('customer.edit')).toBeInTheDocument();
    expect(screen.getByText('Phân hệ: Khách hàng')).toBeInTheDocument();

    const roleManageCheckbox = screen
      .getByText('role.manage')
      .closest('label')!
      .querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(roleManageCheckbox).toBeDisabled();
    expect(roleManageCheckbox).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn hết' }));
    expect(useRbacStore.getState().selectedPermCodes).toEqual(['role.manage']);

    fireEvent.click(screen.getByRole('button', { name: 'Lưu danh sách quyền' }));
    await waitFor(() => {
      expect(mockAssignRolePermissions).toHaveBeenCalledWith('role-ceo', [
        { permissionId: 'p-role', scope: 'ALL' },
      ]);
    });
  });

  it('locks CEO_ADMIN role matrix as read-only for non-CEO_ADMIN callers', async () => {
    useAuthStore.setState({
      user: {
        id: 'custom-mgr',
        organizationId: 'org-1',
        employeeCode: 'MGR01',
        fullName: 'Role Manager',
        email: 'mgr@example.com',
        roles: ['CUSTOM_MGR'],
        permissions: ['role.manage'],
      } as any,
      isAuthenticated: true,
      hasHydrated: true,
    });

    renderWithProviders(<PermissionMatrixModal />);

    await waitFor(() => {
      expect(screen.getByText('Vai trò hệ thống chỉ xem')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Lưu danh sách quyền' })).not.toBeInTheDocument();
  });
});
