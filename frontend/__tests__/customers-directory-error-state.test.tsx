import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { TestProviders } from './test-utils';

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

jest.mock('@/app/(main)/suppliers/components/SupplierManagementContent', () => ({
  SupplierManagementContent: () => <div data-testid="suppliers-tab" />,
}));

import CustomersPage from '@/app/(main)/customers/page';
import { useAuthStore } from '@/lib/stores/auth-store';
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

describe('CustomersPage explicit error, loading, empty, and populated states', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    act(() => {
      useAuthStore.getState().setUser(salesUser);
    });
  });

  it('renders loading skeletons without empty-state copy, error alert, or fake 0 KPIs while pending', () => {
    mockGetCustomers.mockImplementation(() => new Promise(() => {}));

    render(
      <TestProviders>
        <CustomersPage />
      </TestProviders>,
    );

    expect(
      screen.getByRole('status', { name: 'Đang tải danh sách khách hàng' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.queryByText('Bạn chưa phụ trách hoặc import khách hàng nào'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('Chưa có khách hàng nào trong hệ thống'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    expect(screen.queryByText('—')).not.toBeInTheDocument();
  });

  it('renders an explicit error state with retry button on 500 error without fake 0 KPIs or empty-portfolio copy', async () => {
    const serverError = Object.assign(
      new Error('invalid input value for enum customers_customer_type_enum: "BUSINESS"'),
      {
        status: 500,
        response: {
          status: 500,
          data: {
            message: 'Lỗi truy vấn dữ liệu khách hàng từ máy chủ',
          },
        },
      },
    );

    mockGetCustomers.mockRejectedValueOnce(serverError).mockResolvedValueOnce({
      data: [
        {
          id: 'c-1',
          code: 'KH-001',
          displayName: 'Nguyễn Văn A',
          customerType: 'INDIVIDUAL',
          status: 'ACTIVE',
          dossierCount: 2,
          contacts: [],
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      meta: {
        page: 1,
        pageSize: 10,
        total: 1,
        totalPages: 1,
        summary: {
          total: 1,
          active: 1,
          business: 0,
          individual: 1,
        },
      },
    });

    render(
      <TestProviders>
        <CustomersPage />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    expect(screen.getByText(/Không thể tải danh sách khách hàng/i)).toBeInTheDocument();
    expect(screen.getByText(/Lỗi truy vấn dữ liệu khách hàng từ máy chủ/i)).toBeInTheDocument();

    // Must NOT display empty-portfolio messages while in error state
    expect(
      screen.queryByText('Bạn chưa phụ trách hoặc import khách hàng nào'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('Chưa có khách hàng nào trong hệ thống'),
    ).not.toBeInTheDocument();

    // All 4 KPI cards must display unavailable placeholder '—' instead of fake '0'
    expect(screen.getAllByText('—')).toHaveLength(4);
    expect(screen.queryByText('0')).not.toBeInTheDocument();

    // Clicking "Thử lại" calls refetch and recovers to populated view
    const retryButton = screen.getByRole('button', { name: /Thử lại/i });
    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(screen.getByText('Nguyễn Văn A')).toBeInTheDocument();
    });
    expect(mockGetCustomers).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('suppresses CEO empty-state copy on error and falls back to a safe error message when error payload has no readable text', async () => {
    act(() => {
      useAuthStore.getState().setUser(ceoUser);
    });

    mockGetCustomers.mockRejectedValueOnce({
      status: 500,
      response: { status: 500, data: { message: '<html>502 Bad Gateway</html>' } },
    });

    render(
      <TestProviders>
        <CustomersPage />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    expect(
      screen.getByText('Không thể tải danh sách khách hàng. Vui lòng thử lại sau.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Chưa có khách hàng nào trong hệ thống'),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(4);
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('shows 0 KPIs and normal empty-state copy when API succeeds 200 with 0 records', async () => {
    mockGetCustomers.mockResolvedValue({
      data: [],
      meta: {
        page: 1,
        pageSize: 10,
        total: 0,
        totalPages: 0,
        summary: {
          total: 0,
          active: 0,
          business: 0,
          individual: 0,
        },
      },
    });

    render(
      <TestProviders>
        <CustomersPage />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(
        screen.getByText('Bạn chưa phụ trách hoặc import khách hàng nào'),
      ).toBeInTheDocument();
    });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('—')).not.toBeInTheDocument();
    expect(screen.getAllByText('0')).toHaveLength(4);
  });

  it('renders populated customer table and KPI metrics on 200 success', async () => {
    mockGetCustomers.mockResolvedValue({
      data: [
        {
          id: 'c-10',
          code: 'KH-010',
          displayName: 'Công ty Du lịch Biển Xanh',
          customerType: 'INDIVIDUAL',
          status: 'ACTIVE',
          phone: '0909123456',
          dossierCount: 3,
          contacts: [],
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      meta: {
        page: 1,
        pageSize: 10,
        total: 12,
        totalPages: 2,
        summary: {
          total: 12,
          active: 10,
          business: 4,
          individual: 8,
        },
      },
    });

    render(
      <TestProviders>
        <CustomersPage />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByText('Công ty Du lịch Biển Xanh')).toBeInTheDocument();
    });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('10')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('8')).toBeInTheDocument();
  });

  it('joins Nest ValidationPipe string[] error messages safely in the alert', async () => {
    mockGetCustomers.mockRejectedValueOnce({
      status: 400,
      response: {
        status: 400,
        data: {
          message: [
            'Loại khách hàng không hợp lệ',
            'limit must not be greater than 100',
          ],
        },
      },
    });

    render(
      <TestProviders>
        <CustomersPage />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    expect(
      screen.getByText(
        'Loại khách hàng không hợp lệ; limit must not be greater than 100',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(4);
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('shows unavailable KPI placeholders instead of partial-page counts when summary fallback query fails, while keeping table rows intact', async () => {
    mockGetCustomers.mockImplementation((params?: { page?: number; limit?: number }) => {
      if (params?.limit === 100) {
        return Promise.reject(new Error('Summary fallback failed'));
      }
      return Promise.resolve({
        data: [
          {
            id: 'c-20',
            code: 'KH-020',
            displayName: 'Khách hàng Trang 1',
            customerType: 'INDIVIDUAL',
            status: 'ACTIVE',
            phone: '0909999888',
            dossierCount: 1,
            contacts: [],
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
        ],
        meta: {
          page: 1,
          pageSize: 10,
          total: 25,
          totalPages: 3,
        },
      });
    });

    render(
      <TestProviders>
        <CustomersPage />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByText('Khách hàng Trang 1')).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(screen.getAllByText('—')).toHaveLength(4);
    });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getAllByText('Không thể tải dữ liệu')).toHaveLength(4);
    expect(screen.queryByText('25')).not.toBeInTheDocument();
    expect(screen.queryByText('Theo trang dữ liệu tải')).not.toBeInTheDocument();
  });
});
