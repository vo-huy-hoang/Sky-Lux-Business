import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { createFakeHttpTransport, TestProviders } from './test-utils';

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
  usePathname: () => '/reports',
  useParams: () => ({ id: 'cust-corp-1' }),
}));

const mockGetCustomers = jest.fn();
const mockGetCustomer = jest.fn();
const mockGetCustomerDossiers = jest.fn();
const mockGetCustomerActivities = jest.fn();

jest.mock('@/services/customers.service', () => ({
  customersService: {
    getCustomers: (...args: any[]) => mockGetCustomers(...args),
    getCustomer: (...args: any[]) => mockGetCustomer(...args),
    getCustomerDossiers: (...args: any[]) => mockGetCustomerDossiers(...args),
    getCustomerActivities: (...args: any[]) => mockGetCustomerActivities(...args),
    deleteCustomer: jest.fn(),
    deleteContact: jest.fn(),
  },
}));

jest.mock('@/app/(main)/suppliers/components/SupplierManagementContent', () => ({
  SupplierManagementContent: () => <div data-testid="suppliers-tab" />,
}));

jest.mock('@/app/(main)/customers/components/ContactModal', () => ({
  ContactModal: () => null,
}));

import CustomersPage from '@/app/(main)/customers/page';
import CustomerDetailPage from '@/app/(main)/customers/[id]/page';
import { CustomerDetailDrawer } from '@/app/(main)/customers/components/CustomerDetailDrawer';
import ReportsPage from '@/app/(main)/reports/page';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useReportStore } from '@/lib/stores/report-store';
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

describe('Ticket 03: Corporate customer classification & filter across UI', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    act(() => {
      useAuthStore.getState().setUser(salesUser);
    });
  });

  it('classifies COMPANY and ORGANIZATION as Doanh nghiệp in table and fallback KPI, and sends customerTypeGroup on filter selection', async () => {
    mockGetCustomers.mockResolvedValue({
      data: [
        {
          id: 'c-comp',
          organizationId: 'org-1',
          code: 'KH-COMP',
          displayName: 'Công ty Du lịch Ánh Dương',
          customerType: 'COMPANY',
          status: 'ACTIVE',
          dossierCount: 2,
          contacts: [],
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        {
          id: 'c-org',
          organizationId: 'org-1',
          code: 'KH-ORG',
          displayName: 'Hiệp hội Lữ hành Việt Nam',
          customerType: 'ORGANIZATION',
          status: 'ACTIVE',
          dossierCount: 1,
          contacts: [],
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        {
          id: 'c-ind',
          organizationId: 'org-1',
          code: 'KH-IND',
          displayName: 'Nguyễn Văn An',
          customerType: 'INDIVIDUAL',
          status: 'ACTIVE',
          dossierCount: 1,
          contacts: [],
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      meta: { page: 1, pageSize: 10, total: 3, totalPages: 1 },
    });

    render(
      <TestProviders>
        <CustomersPage />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByText('Công ty Du lịch Ánh Dương')).toBeInTheDocument();
      expect(screen.getByText('Hiệp hội Lữ hành Việt Nam')).toBeInTheDocument();
      expect(screen.getByText('Nguyễn Văn An')).toBeInTheDocument();
    });

    const companyRow = screen.getByText('Công ty Du lịch Ánh Dương').closest('tr');
    const orgRow = screen.getByText('Hiệp hội Lữ hành Việt Nam').closest('tr');
    const individualRow = screen.getByText('Nguyễn Văn An').closest('tr');

    expect(companyRow).toHaveTextContent('Doanh nghiệp');
    expect(orgRow).toHaveTextContent('Doanh nghiệp');
    expect(individualRow).toHaveTextContent('Cá nhân');

    // Fallback KPI summary counts 2 corporate (COMPANY + ORGANIZATION) and 1 individual
    await waitFor(() => {
      const kpiCards = document.querySelectorAll('.skylux-kpi');
      const businessKpiCard = Array.from(kpiCards).find((card) =>
        card.textContent?.includes('Doanh nghiệp'),
      );
      const individualKpiCard = Array.from(kpiCards).find((card) =>
        card.textContent?.includes('Cá nhân'),
      );
      expect(businessKpiCard).toHaveTextContent('2');
      expect(individualKpiCard).toHaveTextContent('1');
    });

    // Open "Loại khách hàng" Select filter and choose "Doanh nghiệp"
    const typeSelect = screen.getAllByRole('combobox')[0];
    fireEvent.mouseDown(typeSelect);

    const corporateOption = await screen.findByTitle('Doanh nghiệp');
    fireEvent.click(corporateOption);

    await waitFor(() => {
      expect(mockGetCustomers).toHaveBeenCalledWith(
        expect.objectContaining({
          page: 1,
          limit: 10,
          customerTypeGroup: 'CORPORATE',
        }),
        expect.anything(),
      );
    });

    for (const call of mockGetCustomers.mock.calls) {
      expect(call[0]?.customerType).not.toBe('BUSINESS');
      expect(call[0]?.customerTypeGroup).not.toBe('BUSINESS');
    }

    // Switch filter to "Cá nhân"
    fireEvent.mouseDown(typeSelect);
    const individualOption = await screen.findByTitle('Cá nhân');
    fireEvent.click(individualOption);

    await waitFor(() => {
      expect(mockGetCustomers).toHaveBeenCalledWith(
        expect.objectContaining({
          page: 1,
          limit: 10,
          customerTypeGroup: 'INDIVIDUAL',
        }),
        expect.anything(),
      );
    });
  });

  it.each(['COMPANY', 'ORGANIZATION'] as const)(
    'displays Doanh nghiệp for %s in CustomerDetailDrawer and CustomerDetailPage',
    async (customerType) => {
      mockGetCustomer.mockResolvedValue({
        id: 'cust-corp-1',
        organizationId: 'org-1',
        code: 'KH-CORP',
        displayName: 'Tập đoàn Sky-Lux',
        customerType,
        status: 'ACTIVE',
        contacts: [],
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      });
      mockGetCustomerDossiers.mockResolvedValue({
        data: [],
        meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
      });
      mockGetCustomerActivities.mockResolvedValue({
        data: [],
        meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      });

      const { unmount } = render(
        <TestProviders>
          <CustomerDetailDrawer
            visible={true}
            customerId="cust-corp-1"
            onClose={jest.fn()}
          />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getByText('Doanh nghiệp')).toBeInTheDocument();
      });
      expect(screen.queryByText('Cá nhân')).not.toBeInTheDocument();

      unmount();

      render(
        <TestProviders>
          <CustomerDetailPage />
        </TestProviders>,
      );

      await waitFor(() => {
        expect(screen.getAllByText('Doanh nghiệp')).toHaveLength(2);
      });
      expect(screen.queryByText('Cá nhân')).not.toBeInTheDocument();
    },
  );

  it('displays Doanh nghiệp for COMPANY and ORGANIZATION and Cá nhân for INDIVIDUAL on ReportsPage customer tab', async () => {
    act(() => {
      useAuthStore.getState().setUser({
        ...salesUser,
        permissions: ['report.view'],
      });
      useReportStore.getState().setReportType('customer');
    });

    const transport = createFakeHttpTransport();
    transport.on('GET', '/reports/customer', () => ({
      data: [
        {
          customerId: 'c-comp',
          customerCode: 'KH-COMP',
          customerName: 'Công ty Du lịch Ánh Dương',
          customerType: 'COMPANY',
          dossierCount: 3,
          revenueGross: 100000000,
          revenueNet: 95000000,
          costGross: 70000000,
          costNet: 65000000,
          profit: 30000000,
          profitMargin: 31.5,
          customerPaid: 95000000,
          customerOutstanding: 0,
        },
        {
          customerId: 'c-org',
          customerCode: 'KH-ORG',
          customerName: 'Tổ chức Xúc tiến Du lịch',
          customerType: 'ORGANIZATION',
          dossierCount: 2,
          revenueGross: 50000000,
          revenueNet: 50000000,
          costGross: 35000000,
          costNet: 35000000,
          profit: 15000000,
          profitMargin: 30,
          customerPaid: 50000000,
          customerOutstanding: 0,
        },
        {
          customerId: 'c-ind',
          customerCode: 'KH-IND',
          customerName: 'Trần Thị Bình',
          customerType: 'INDIVIDUAL',
          dossierCount: 1,
          revenueGross: 20000000,
          revenueNet: 20000000,
          costGross: 15000000,
          costNet: 15000000,
          profit: 5000000,
          profitMargin: 25,
          customerPaid: 20000000,
          customerOutstanding: 0,
        },
      ],
      meta: {
        page: 1,
        pageSize: 20,
        total: 3,
        totalPages: 1,
        summary: {
          revenueGross: 170000000,
          revenueNet: 165000000,
          costGross: 120000000,
          costNet: 115000000,
          profit: 50000000,
          profitMargin: 30.3,
        },
      },
    }));
    transport.on('GET', '/reports', () => ({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    }));

    render(
      <TestProviders transport={transport}>
        <ReportsPage />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getByText('Công ty Du lịch Ánh Dương')).toBeInTheDocument();
      expect(screen.getByText('Tổ chức Xúc tiến Du lịch')).toBeInTheDocument();
      expect(screen.getByText('Trần Thị Bình')).toBeInTheDocument();
    });

    const companyRow = screen.getByText('Công ty Du lịch Ánh Dương').closest('tr');
    const orgRow = screen.getByText('Tổ chức Xúc tiến Du lịch').closest('tr');
    const individualRow = screen.getByText('Trần Thị Bình').closest('tr');

    expect(companyRow).toHaveTextContent('Doanh nghiệp');
    expect(orgRow).toHaveTextContent('Doanh nghiệp');
    expect(individualRow).toHaveTextContent('Cá nhân');
  });
});
