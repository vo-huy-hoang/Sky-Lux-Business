import '@testing-library/jest-dom';
import React, { useState } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { TrashEntityArchiveSwitcher } from '@/components/trash/TrashEntityArchiveSwitcher';
import { useAuthStore } from '@/lib/stores/auth-store';
import { renderWithProviders } from './test-utils';

const mockPush = jest.fn();
const mockGetDeleted = jest.fn();
const mockRestore = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

jest.mock('@/services/trash.service', () => ({
  trashService: {
    getDeleted: (...args: any[]) => mockGetDeleted(...args),
    restore: (...args: any[]) => mockRestore(...args),
  },
}));

function TestHarness() {
  const [mode, setMode] = useState<'active' | 'archived'>('active');
  return (
    <TrashEntityArchiveSwitcher
      entity="customers"
      activeLabel="Khách hàng hoạt động"
      activeCount={12}
      mode={mode}
      onModeChange={setMode}
      activeContent={<div>ACTIVE_CUSTOMERS_TABLE</div>}
    />
  );
}

describe('TrashEntityArchiveSwitcher', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: 'sales-1',
        organizationId: 'org-1',
        employeeCode: 'SL01',
        fullName: 'Sales User',
        email: 'sales@example.com',
        roles: ['SALES'],
        permissions: [
          'trash.access',
          'trash.customers.view',
          'trash.customers.restore',
        ],
      } as any,
      isAuthenticated: true,
      hasHydrated: true,
    });
  });

  it('renders only activeContent when user lacks trash permission', () => {
    useAuthStore.setState({
      user: {
        id: 'sales-no-trash',
        roles: ['SALES'],
        permissions: ['customer.view'],
      } as any,
      isAuthenticated: true,
      hasHydrated: true,
    });

    renderWithProviders(<TestHarness />);

    expect(screen.getByText('ACTIVE_CUSTOMERS_TABLE')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Thùng rác/i })).not.toBeInTheDocument();
  });

  it('switches to deleted mode, lists deleted customers, and restores via Popconfirm', async () => {
    mockGetDeleted.mockResolvedValue({
      data: [
        {
          id: 'cust-1',
          name: 'Công ty Satguru',
          details: 'KH-001',
          deletedAt: '2026-12-20T00:00:00.000Z',
          canRestore: true,
        },
      ],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    });
    mockRestore.mockResolvedValue({ restored: true });

    renderWithProviders(<TestHarness />);

    expect(screen.getByText('ACTIVE_CUSTOMERS_TABLE')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Thùng rác/i }));

    await waitFor(() => {
      expect(screen.getByText('Công ty Satguru')).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Khôi phục Công ty Satguru' }),
    );
    await waitFor(() => {
      expect(
        screen.getByText('Khôi phục "Công ty Satguru" về trạng thái hoạt động.'),
      ).toBeInTheDocument();
    });

    const popconfirmOkButtons = screen.getAllByRole('button', {
      name: 'Khôi phục',
    });
    fireEvent.click(popconfirmOkButtons[popconfirmOkButtons.length - 1]);

    await waitFor(() => {
      expect(mockRestore).toHaveBeenCalledWith('customers', 'cust-1');
    });
  });

  it('disables restore when user lacks restore permission or record is blocked', async () => {
    useAuthStore.setState({
      user: {
        id: 'sales-view-only',
        roles: ['SALES'],
        permissions: ['trash.access', 'trash.customers.view'],
      } as any,
      isAuthenticated: true,
      hasHydrated: true,
    });
    mockGetDeleted.mockResolvedValue({
      data: [
        {
          id: 'cust-2',
          name: 'Khách Chỉ Xem',
          deletedAt: '2026-12-20T00:00:00.000Z',
          canRestore: true,
        },
      ],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    });

    renderWithProviders(<TestHarness />);
    fireEvent.click(screen.getByRole('tab', { name: /Thùng rác/i }));

    await waitFor(() => {
      expect(screen.getByText('Khách Chỉ Xem')).toBeInTheDocument();
    });

    expect(
      screen.getByRole('button', { name: 'Khôi phục Khách Chỉ Xem' }),
    ).toBeDisabled();
  });

  it('supports keyboard ArrowRight/ArrowLeft switching across active and trash tabs', async () => {
    mockGetDeleted.mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    });

    renderWithProviders(<TestHarness />);

    const activeTab = screen.getByRole('tab', { name: /Khách hàng hoạt động/i });
    const trashTab = screen.getByRole('tab', { name: /Thùng rác/i });

    expect(activeTab).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(activeTab, { key: 'ArrowRight' });

    await waitFor(() => {
      expect(trashTab).toHaveAttribute('aria-selected', 'true');
    });
    expect(screen.getByRole('tabpanel')).toHaveAttribute(
      'aria-labelledby',
      trashTab.id,
    );

    fireEvent.keyDown(trashTab, { key: 'ArrowLeft' });
    await waitFor(() => {
      expect(activeTab).toHaveAttribute('aria-selected', 'true');
    });
  });
});
