import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { TestProviders } from './test-utils';

jest.mock('@rc-component/util/lib/getScrollBarSize', () => ({
  __esModule: true,
  default: () => 0,
  getTargetScrollBarSize: () => ({ width: 0, height: 0 }),
}));


const mockPush = jest.fn();
let mockCustomerId = 'cust-b-uuid';

jest.mock('next/navigation', () => ({
  useParams: () => ({ id: mockCustomerId }),
  useRouter: () => ({
    push: mockPush,
  }),
}));

const mockGetCustomer = jest.fn();
const mockGetCustomerDossiers = jest.fn();
const mockGetCustomerActivities = jest.fn();
const mockDeleteContact = jest.fn();

jest.mock('@/services/customers.service', () => ({
  customersService: {
    getCustomer: (...args: any[]) => mockGetCustomer(...args),
    getCustomerDossiers: (...args: any[]) => mockGetCustomerDossiers(...args),
    getCustomerActivities: (...args: any[]) => mockGetCustomerActivities(...args),
    deleteContact: (...args: any[]) => mockDeleteContact(...args),
  },
}));

jest.mock('@/app/(main)/customers/components/ContactModal', () => ({
  ContactModal: () => null,
}));

import CustomerDetailPage from '@/app/(main)/customers/[id]/page';
import { CustomerDetailDrawer } from '@/app/(main)/customers/components/CustomerDetailDrawer';

describe('Ticket 03: Customer Detail & Drawer Anti-IDOR 404 Guard', () => {
  const makeClient = () =>
    new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

  beforeEach(() => {
    jest.clearAllMocks();
    mockCustomerId = 'cust-b-uuid';
  });

  it('renders clear Vietnamese feedback and back button when CustomerDetailPage receives 404', async () => {
    const notFoundError = Object.assign(new Error('Not Found'), {
      response: {
        status: 404,
        data: {
          message: 'Không tìm thấy khách hàng với ID "cust-b-uuid" trong doanh nghiệp của bạn',
        },
      },
    });
    mockGetCustomer.mockRejectedValue(notFoundError);

    const qc = makeClient();
    render(
      <TestProviders queryClient={qc}>
        <CustomerDetailPage />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(
          'Không tìm thấy khách hàng hoặc bạn không có quyền truy cập',
        ),
      ).toBeInTheDocument();
    });

    expect(mockGetCustomerDossiers).not.toHaveBeenCalled();
    expect(mockGetCustomerActivities).not.toHaveBeenCalled();

    const backButton = screen.getByRole('button', { name: /Quay lại danh sách/i });
    fireEvent.click(backButton);
    expect(mockPush).toHaveBeenCalledWith('/customers');
  });

  it('renders customer details when CustomerDetailPage succeeds', async () => {
    mockGetCustomer.mockResolvedValue({
      id: 'cust-a-uuid',
      code: 'KH-A01',
      displayName: 'Công ty Du lịch Ánh Dương',
      customerType: 'BUSINESS',
      status: 'ACTIVE',
      contacts: [],
      createdAt: '2026-10-01T00:00:00Z',
      updatedAt: '2026-10-01T00:00:00Z',
    });
    mockGetCustomerDossiers.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
    });
    mockGetCustomerActivities.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    });

    mockCustomerId = 'cust-a-uuid';
    const qc = makeClient();
    render(
      <TestProviders queryClient={qc}>
        <CustomerDetailPage />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Chi tiết khách hàng - Công ty Du lịch Ánh Dương/),
      ).toBeInTheDocument();
    });
  });

  it('opens confirmation modal outside Dropdown and deletes customer contact when confirmed', async () => {
    mockGetCustomer.mockResolvedValue({
      id: 'cust-a-uuid',
      code: 'KH-A01',
      displayName: 'Công ty Du lịch Ánh Dương',
      customerType: 'BUSINESS',
      status: 'ACTIVE',
      contacts: [
        {
          id: 'contact-1',
          name: 'Nguyễn Văn Liên Hệ',
          phone: '0901234567',
          email: 'contact@anhduong.vn',
          isPrimary: false,
        },
      ],
      createdAt: '2026-10-01T00:00:00Z',
      updatedAt: '2026-10-01T00:00:00Z',
    });
    mockGetCustomerDossiers.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
    });
    mockGetCustomerActivities.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    });
    mockDeleteContact.mockResolvedValue({ deleted: true });

    mockCustomerId = 'cust-a-uuid';
    const qc = makeClient();
    render(
      <TestProviders queryClient={qc}>
        <CustomerDetailPage />
      </TestProviders>,
    );

    await waitFor(() => {
      const contactCells = screen.getAllByText('Nguyễn Văn Liên Hệ');
      expect(contactCells.some((el) => Boolean(el.closest('tr')))).toBe(true);
    });

    const contactRow = screen
      .getAllByText('Nguyễn Văn Liên Hệ')
      .find((el) => Boolean(el.closest('tr')))
      ?.closest('tr');
    const triggerButton = contactRow?.querySelector('button');
    expect(triggerButton).toBeTruthy();
    fireEvent.click(triggerButton!);

    const deleteItem = await screen.findByText('Xóa liên hệ');
    fireEvent.click(deleteItem);

    await waitFor(() => {
      expect(screen.getAllByText('Xóa người liên hệ').length).toBeGreaterThan(0);
      expect(screen.getByText('Bạn có chắc chắn muốn xóa người liên hệ này?')).toBeInTheDocument();
    });

    const confirmBtn = await screen.findByRole('button', { name: 'Xóa' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockDeleteContact).toHaveBeenCalledWith('cust-a-uuid', 'contact-1');
    });
  });

  it('renders clear Vietnamese feedback and close button when CustomerDetailDrawer receives 404', async () => {
    const notFoundError = Object.assign(new Error('Not Found'), {
      response: { status: 404 },
    });
    mockGetCustomer.mockRejectedValue(notFoundError);
    const onClose = jest.fn();

    const qc = makeClient();
    render(
      <TestProviders queryClient={qc}>
        <CustomerDetailDrawer
          visible={true}
          customerId="cust-b-uuid"
          onClose={onClose}
        />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(
          'Không tìm thấy khách hàng hoặc bạn không có quyền truy cập',
        ),
      ).toBeInTheDocument();
    });

    expect(mockGetCustomerDossiers).not.toHaveBeenCalled();

    const closeButtons = screen.getAllByRole('button', { name: /Đóng/i });
    fireEvent.click(closeButtons[closeButtons.length - 1]);
    expect(onClose).toHaveBeenCalled();
  });

  it('renders customer details and tabs when CustomerDetailDrawer succeeds', async () => {
    mockGetCustomer.mockResolvedValue({
      id: 'cust-a-uuid',
      code: 'KH-A01',
      displayName: 'Khách hàng Hợp Lệ',
      customerType: 'INDIVIDUAL',
      status: 'ACTIVE',
      contacts: [],
      createdAt: '2026-10-01T00:00:00Z',
      updatedAt: '2026-10-01T00:00:00Z',
    });
    mockGetCustomerDossiers.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 10, total: 0, totalPages: 0 },
    });

    const qc = makeClient();
    render(
      <TestProviders queryClient={qc}>
        <CustomerDetailDrawer
          visible={true}
          customerId="cust-a-uuid"
          onClose={jest.fn()}
        />
      </TestProviders>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('Khách hàng Hợp Lệ').length).toBeGreaterThan(0);
    });
    expect(screen.getByText('Thông tin chung')).toBeInTheDocument();
  });
});
