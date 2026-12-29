import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('@rc-component/util/lib/getScrollBarSize', () => ({
  __esModule: true,
  default: () => 0,
  getTargetScrollBarSize: () => ({ width: 0, height: 0 }),
}));


const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

const mockGetCustomers = jest.fn();
jest.mock('@/services/customers.service', () => ({
  customersService: {
    getCustomers: (...args: any[]) => mockGetCustomers(...args),
    deleteCustomer: jest.fn(),
  },
}));

jest.mock('@/services/suppliers.service', () => ({
  suppliersService: {
    getSuppliers: jest.fn().mockResolvedValue({ data: [], meta: { total: 0 } }),
  },
}));

jest.mock('@/app/(main)/suppliers/components/SupplierManagementContent', () => ({
  SupplierManagementContent: () => <div data-testid="suppliers-tab" />,
}));

import CustomersPage from '@/app/(main)/customers/page';
import { useAuthStore } from '@/lib/stores/auth-store';
import { queryKeys } from '@/lib/query-keys';
import type { UserProfile } from '@/types/auth';

const salesUser: UserProfile = {
  id: 'sales-1',
  email: 'sales1@skylux.vn',
  fullName: 'Đào Thị Sự',
  employeeCode: 'NV001',
  organizationId: 'org-1',
  roles: ['SALES'],
  permissions: ['customer.manage', 'dossier.view.own'],
};

const ceoUser: UserProfile = {
  id: 'ceo-1',
  email: 'ceo@skylux.vn',
  fullName: 'CEO Admin',
  employeeCode: 'CEO01',
  organizationId: 'org-1',
  roles: ['CEO_ADMIN'],
  permissions: ['*'],
};

describe('Ticket 01: Customers Directory Scoped UI Hints & Controls', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const makeClient = () =>
    new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

  it('shows scoped customer hint and scoped empty state for SALES users without dead More button', async () => {
    act(() => {
      useAuthStore.getState().setUser(salesUser);
    });

    mockGetCustomers.mockResolvedValue({
      data: [
        {
          id: 'c-1',
          code: 'IMP-123',
          displayName: 'Khách hàng Sales A',
          customerType: 'INDIVIDUAL',
          status: 'ACTIVE',
          dossierCount: 1,
          contacts: [],
        },
      ],
      meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
    });

    const qc = makeClient();
    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <CustomersPage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
      expect(screen.getByText('Khách hàng Sales A')).toBeInTheDocument();
    });

    expect(screen.queryByText('Tổng khách hàng')).toBeNull();
    expect(screen.queryByLabelText('Mở thêm thao tác')).toBeNull();

    unmount();

    // Empty state for SALES
    mockGetCustomers.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 10, total: 0, totalPages: 0 },
    });

    const qcEmpty = makeClient();
    render(
      <QueryClientProvider client={qcEmpty}>
        <CustomersPage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(
        screen.getByText('Bạn chưa phụ trách hoặc import khách hàng nào'),
      ).toBeInTheDocument();
    });
  });

  it('shows organization-wide hint for CEO_ADMIN / OPERATOR users', async () => {
    act(() => {
      useAuthStore.getState().setUser(ceoUser);
    });

    mockGetCustomers.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 10, total: 0, totalPages: 0 },
    });

    const qc = makeClient();
    render(
      <QueryClientProvider client={qc}>
        <CustomersPage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(
        screen.getByText('Chưa có khách hàng nào trong hệ thống'),
      ).toBeInTheDocument();
    });
  });

  it('fetches customer list once without firing a redundant 100-row summary fallback query', async () => {
    act(() => {
      useAuthStore.getState().setUser(salesUser);
    });

    mockGetCustomers.mockResolvedValue({
      data: [
        {
          id: 'c-1',
          code: 'IMP-123',
          displayName: 'Khách hàng Sales A',
          customerType: 'INDIVIDUAL',
          status: 'ACTIVE',
          dossierCount: 1,
          contacts: [],
        },
      ],
      meta: {
        page: 1,
        pageSize: 10,
        total: 145,
        totalPages: 15,
        summary: {
          total: 145,
          active: 140,
          business: 45,
          individual: 100,
        },
      },
    });

    const qc = makeClient();
    render(
      <QueryClientProvider client={qc}>
        <CustomersPage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Khách hàng Sales A')).toBeInTheDocument();
    });

    expect(screen.queryByText('Tổng khách hàng')).not.toBeInTheDocument();
    expect(mockGetCustomers).toHaveBeenCalledTimes(1);
  });

  it('does not refetch customers while the supplier directory is open', async () => {
    act(() => useAuthStore.getState().setUser(ceoUser));
    mockGetCustomers.mockResolvedValue({
      data: [], meta: { page: 1, pageSize: 10, total: 0, totalPages: 0 },
    });
    const qc = makeClient();
    render(<QueryClientProvider client={qc}><CustomersPage /></QueryClientProvider>);
    await waitFor(() => expect(mockGetCustomers).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByText('Nhà cung cấp'));
    await screen.findByTestId('suppliers-tab');
    await act(async () => { await qc.invalidateQueries({ queryKey: queryKeys.customers.all }); });
    expect(mockGetCustomers).toHaveBeenCalledTimes(1);
  });
});
