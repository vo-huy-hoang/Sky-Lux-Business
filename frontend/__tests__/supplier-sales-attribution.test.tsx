import React from 'react';
import { App } from 'antd';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SupplierItem } from '@/types/supplier';

const mockCreateSupplier = jest.fn();
const mockUpdateSupplier = jest.fn();
const mockGetSupplier = jest.fn();
const mockUseAssignableUsers = jest.fn();

jest.mock('@/services/suppliers.service', () => ({
  suppliersService: {
    createSupplier: (...args: any[]) => mockCreateSupplier(...args),
    updateSupplier: (...args: any[]) => mockUpdateSupplier(...args),
    getSupplier: (...args: any[]) => mockGetSupplier(...args),
  },
}));

jest.mock('@/hooks/use-kpis', () => ({
  useAssignableUsers: (...args: any[]) => mockUseAssignableUsers(...args),
}));

jest.mock('@/hooks/use-suppliers', () => ({
  useSupplierDossiers: () => ({
    data: { data: [], meta: { total: 0 } },
    isLoading: false,
    isFetching: false,
  }),
}));

let mockAuthState: {
  user: { id: string; fullName: string; roles: string[]; permissions: string[] };
  isExecutiveAdmin: () => boolean;
  hasPermission: (perm: string) => boolean;
  canViewSuppliers: () => boolean;
};

jest.mock('@/lib/stores/auth-store', () => ({
  useAuthStore: (selector: (s: any) => any) => selector(mockAuthState),
}));

import { SupplierFormModal } from '@/app/(main)/suppliers/components/SupplierFormModal';
import { SupplierDetailDrawer } from '@/app/(main)/suppliers/components/SupplierDetailDrawer';

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <App>{ui}</App>
    </QueryClientProvider>,
  );
}

describe('Per-Sales Supplier Attribution UI (Way 2)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState = {
      user: {
        id: 'ceo-1',
        fullName: 'Nguyễn Viết Trãi',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      },
      isExecutiveAdmin: () => true,
      hasPermission: () => true,
      canViewSuppliers: () => true,
    };
    mockUseAssignableUsers.mockReturnValue({
      data: {
        data: [
          {
            id: 'sales-1',
            fullName: 'Phan Thị Thu',
            employeeCode: 'NV01',
          },
        ],
      },
      isLoading: false,
    });
  });

  it('allows manager to pick assignedSalesId on create and clear it on edit', async () => {
    mockCreateSupplier.mockResolvedValueOnce({ id: 'sup-1' });
    mockUpdateSupplier.mockResolvedValueOnce({ id: 'sup-1' });

    const { rerender } = renderWithQuery(
      <SupplierFormModal visible onCancel={jest.fn()} />,
    );

    fireEvent.change(screen.getByPlaceholderText('VD: NCC-HOTEL-01'), {
      target: { value: 'TA-001' },
    });
    fireEvent.change(
      screen.getByPlaceholderText('VD: Khách sạn Mường Thanh Luxury'),
      { target: { value: 'Đối tác TA Japan' } },
    );

    const salesSelect = screen.getByRole('combobox', {
      name: /nhân sự sales phụ trách/i,
    });
    fireEvent.mouseDown(salesSelect);
    fireEvent.click(await screen.findByText('Phan Thị Thu (NV01)'));

    fireEvent.click(screen.getByRole('button', { name: /tạo mới/i }));

    await waitFor(() => {
      expect(mockCreateSupplier).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'TA-001',
          name: 'Đối tác TA Japan',
          assignedSalesId: 'sales-1',
        }),
      );
    });

    const editingSupplier: SupplierItem = {
      id: 'sup-1',
      organizationId: 'org-1',
      code: 'TA-001',
      name: 'Đối tác TA Japan',
      status: 'ACTIVE',
      assignedSalesId: null,
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    };

    rerender(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <App>
          <SupplierFormModal
            visible
            initialData={editingSupplier}
            onCancel={jest.fn()}
          />
        </App>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /lưu thay đổi/i }));

    await waitFor(() => {
      expect(mockUpdateSupplier).toHaveBeenCalledWith(
        'sup-1',
        expect.objectContaining({
          assignedSalesId: null,
        }),
      );
    });
  });

  it('shows self auto-attribution for SALES without calling assignees endpoint and renders assignedSales in SupplierDetailDrawer', async () => {
    mockAuthState = {
      user: {
        id: 'sales-1',
        fullName: 'Phan Thị Thu',
        roles: ['SALES'],
        permissions: ['supplier.manage', 'kpi.view', 'kpi.manage'],
      },
      isExecutiveAdmin: () => false,
      hasPermission: (perm: string) =>
        ['supplier.manage', 'kpi.view', 'kpi.manage'].includes(perm),
      canViewSuppliers: () => true,
    };

    renderWithQuery(<SupplierFormModal visible onCancel={jest.fn()} />);

    expect(mockUseAssignableUsers).toHaveBeenCalledWith(false);
    expect(
      screen.getByDisplayValue('Phan Thị Thu (tự động gắn)'),
    ).toBeInTheDocument();

    mockGetSupplier.mockResolvedValueOnce({
      id: 'sup-1',
      organizationId: 'org-1',
      code: 'TA-001',
      name: 'Đối tác TA Japan',
      status: 'ACTIVE',
      assignedSalesId: 'sales-1',
      assignedSales: { id: 'sales-1', fullName: 'Phan Thị Thu' },
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    });

    renderWithQuery(
      <SupplierDetailDrawer
        visible
        supplierId="sup-1"
        onClose={jest.fn()}
      />,
    );

    expect(await screen.findByText('Nhân sự Sales phụ trách')).toBeInTheDocument();
    expect(await screen.findByText('Phan Thị Thu')).toBeInTheDocument();
  });
});
