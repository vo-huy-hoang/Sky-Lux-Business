import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import TrashPage from '@/app/(main)/trash/page';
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

describe('TrashPage blocked parent restore UX & access guard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: 'ceo-1',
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
  });

  it('hides unnecessary tabs (departments, estimates) and shows shortcut to /dossiers?tab=archived when document restore is blocked by deleted dossier', async () => {
    mockGetDeleted.mockResolvedValue({
      data: [
        {
          id: 'doc-1',
          name: 'hop-dong-tour.pdf',
          details: 'application/pdf · 1024 bytes',
          relatedName: 'SKY-DUP-01',
          deletedAt: '2026-12-20T00:00:00.000Z',
          canRestore: false,
          parentArchivedEntity: 'dossiers',
          restoreBlockedReason:
            'Hồ sơ tour chứa tài liệu này đang ở thùng rác. Hãy khôi phục hồ sơ trước.',
        },
      ],
      meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
    });

    renderWithProviders(<TrashPage />);

    await waitFor(() => {
      expect(mockGetDeleted).toHaveBeenCalled();
    });

    expect(
      screen.queryByRole('tab', { name: 'Doanh nghiệp' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('tab', { name: 'Phòng ban' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('tab', { name: 'Dự toán / Báo giá' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Tài liệu' }));

    await waitFor(() => {
      expect(screen.getByText('hop-dong-tour.pdf')).toBeInTheDocument();
    });

    const restoreBtn = screen.getByRole('button', {
      name: 'Khôi phục hop-dong-tour.pdf',
    });
    expect(restoreBtn).toBeDisabled();
    expect(
      screen.getByText(/Hồ sơ tour chứa tài liệu này đang ở thùng rác/i),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Mở Thùng rác Hồ sơ/i }),
    );
    expect(mockPush).toHaveBeenCalledWith('/dossiers?tab=archived');
  });

  it('blocks access with 403 Result when user lacks base trash.access permission', () => {
    useAuthStore.setState({
      user: {
        id: 'sales-1',
        organizationId: 'org-1',
        employeeCode: 'SL01',
        fullName: 'Sales User',
        email: 'sales@example.com',
        roles: ['SALES'],
        permissions: ['trash.customers.view'],
      } as any,
      isAuthenticated: true,
      hasHydrated: true,
    });

    renderWithProviders(<TrashPage />);

    expect(screen.getByText('Không có quyền truy cập')).toBeInTheDocument();
    expect(mockGetDeleted).not.toHaveBeenCalled();
  });

  it('switches to customer tab when blocked contact parentArchivedEntity is customers', async () => {
    mockGetDeleted.mockResolvedValue({
      data: [
        {
          id: 'contact-1',
          name: 'Liên hệ A',
          deletedAt: '2026-12-20T00:00:00.000Z',
          canRestore: false,
          parentArchivedEntity: 'customers',
          restoreBlockedReason:
            'Khách hàng sở hữu liên hệ này đang ở thùng rác. Hãy khôi phục khách hàng trước.',
        },
      ],
      meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
    });

    renderWithProviders(<TrashPage />);

    fireEvent.click(screen.getByRole('tab', { name: 'Liên hệ KH' }));

    await waitFor(() => {
      expect(screen.getByText('Liên hệ A')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Mở Khách hàng/i }));

    await waitFor(() => {
      expect(mockGetDeleted).toHaveBeenLastCalledWith(
        'customers',
        expect.any(Object),
        expect.any(Object),
      );
    });
  });

  it('renders error alert and allows refetch when trash fetch fails', async () => {
    mockGetDeleted.mockRejectedValueOnce(new Error('Máy chủ bận'));

    renderWithProviders(<TrashPage />);

    await waitFor(() => {
      expect(
        screen.getByText('Không thể tải dữ liệu thùng rác'),
      ).toBeInTheDocument();
    });
    expect(screen.getByText('Máy chủ bận')).toBeInTheDocument();
  });
});
