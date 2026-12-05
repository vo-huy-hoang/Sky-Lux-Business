import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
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
  },
}));

const mockGetSuppliers = jest.fn();
jest.mock('@/services/suppliers.service', () => ({
  suppliersService: {
    getSuppliers: (...args: any[]) => mockGetSuppliers(...args),
  },
}));

jest.mock('@/app/(main)/suppliers/components/SupplierManagementContent', () => ({
  SupplierManagementContent: () => <div data-testid="suppliers-content" />,
}));

import { PartnerDirectorySwitcher } from '@/components/common/PartnerDirectorySwitcher';
import SuppliersPage from '@/app/(main)/suppliers/page';
import { useAuthStore } from '@/lib/stores/auth-store';
import type { UserProfile } from '@/types/auth';

const ceoUser: UserProfile = {
  id: 'ceo-1',
  email: 'ceo@skylux.vn',
  fullName: 'CEO Admin',
  employeeCode: 'CEO01',
  organizationId: 'org-1',
  roles: ['CEO_ADMIN'],
  permissions: ['*'],
};

const operatorUser: UserProfile = {
  id: 'op-1',
  email: 'op@skylux.vn',
  fullName: 'Operator',
  employeeCode: 'OP01',
  organizationId: 'org-1',
  roles: ['OPERATOR'],
  permissions: ['supplier.manage'],
};

function makeClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

describe('PartnerDirectorySwitcher', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders both customer and supplier options with count badges and switches tabs on click', () => {
    const onChange = jest.fn();
    const qc = makeClient();

    render(
      <QueryClientProvider client={qc}>
        <PartnerDirectorySwitcher
          activeTab="customers"
          onChange={onChange}
          customerTotal={42}
          supplierTotal={18}
        />
      </QueryClientProvider>,
    );

    const segmented = screen.getByLabelText(
      'Chuyển danh mục Khách hàng và Nhà cung cấp',
    );
    expect(segmented).toHaveClass('skylux-directory-segmented');
    expect(segmented).not.toHaveClass('ant-segmented-block');

    expect(screen.getByText('Khách hàng')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('Nhà cung cấp')).toBeInTheDocument();
    expect(screen.getByText('18')).toBeInTheDocument();

    expect(mockGetCustomers).not.toHaveBeenCalled();
    expect(mockGetSuppliers).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Nhà cung cấp'));
    expect(onChange).toHaveBeenCalledWith('suppliers');
  });

  it('does not show fake zero badges or fire duplicate queries when parent passes null', () => {
    const qc = makeClient();

    render(
      <QueryClientProvider client={qc}>
        <PartnerDirectorySwitcher
          activeTab="customers"
          onChange={jest.fn()}
          customerTotal={null}
          supplierTotal={null}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('Khách hàng')).toBeInTheDocument();
    expect(screen.getByText('Nhà cung cấp')).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    expect(mockGetCustomers).not.toHaveBeenCalled();
    expect(mockGetSuppliers).not.toHaveBeenCalled();
  });

  it('fetches lightweight totals automatically on SuppliersPage for CEO_ADMIN and routes back to /customers', async () => {
    act(() => {
      useAuthStore.getState().setUser(ceoUser);
    });

    mockGetCustomers.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 1, total: 95, totalPages: 95 },
    });
    mockGetSuppliers.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 1, total: 24, totalPages: 24 },
    });

    const qc = makeClient();
    render(
      <QueryClientProvider client={qc}>
        <SuppliersPage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('95')).toBeInTheDocument();
      expect(screen.getByText('24')).toBeInTheDocument();
    });

    expect(mockGetCustomers).toHaveBeenCalledWith(
      { page: 1, limit: 1 },
      expect.objectContaining({ signal: expect.anything() }),
    );
    expect(mockGetSuppliers).toHaveBeenCalledWith(
      { page: 1, limit: 1 },
      expect.objectContaining({ signal: expect.anything() }),
    );

    fireEvent.click(screen.getByText('Khách hàng'));
    expect(mockPush).toHaveBeenCalledWith('/customers');
  });

  it('hides executive directory switcher for non-CEO roles on SuppliersPage', () => {
    act(() => {
      useAuthStore.getState().setUser(operatorUser);
    });

    const qc = makeClient();
    render(
      <QueryClientProvider client={qc}>
        <SuppliersPage />
      </QueryClientProvider>,
    );

    expect(screen.getByTestId('suppliers-content')).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Chuyển danh mục Khách hàng và Nhà cung cấp'),
    ).not.toBeInTheDocument();
  });
});
