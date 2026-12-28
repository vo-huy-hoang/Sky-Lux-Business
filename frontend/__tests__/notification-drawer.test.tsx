import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationDrawer } from '@/components/layout/NotificationDrawer';
import { useUIStore } from '@/lib/stores/ui-store';
import { notificationsService } from '@/services/notifications.service';

const mockPush = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@/services/notifications.service', () => ({
  notificationsService: {
    getNotifications: jest.fn(),
    getUnreadCount: jest.fn(),
    markAsRead: jest.fn(),
    markAllAsRead: jest.fn(),
  },
}));

function renderDrawer() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <NotificationDrawer />
    </QueryClientProvider>,
  );
}

describe('Group 1: NotificationDrawer (No Delete, 50-item cap, server Unread filter, safe links)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useUIStore.setState({
      notificationsDrawerOpen: true,
    });
    (notificationsService.getUnreadCount as jest.Mock).mockResolvedValue({
      unreadCount: 3,
    });
    (notificationsService.markAsRead as jest.Mock).mockResolvedValue({
      id: 'n-1',
      isRead: true,
    });
    (notificationsService.markAllAsRead as jest.Mock).mockResolvedValue({
      updatedCount: 3,
    });
  });

  it('omits Delete / Clear All buttons, queries server-side Unread tab, and shows 50-item cap hint when total > 50', async () => {
    (notificationsService.getNotifications as jest.Mock).mockImplementation(
      async (query: { isRead?: boolean; limit?: number }) => {
        if (query?.isRead === false) {
          return {
            data: [
              {
                id: 'n-unread-51',
                organizationId: 'org-1',
                userId: 'u-1',
                title: 'Hồ sơ #51 chưa đọc',
                content: 'Nằm ngoài top 50 của tab Tất cả',
                type: 'DOSSIER',
                linkUrl: '/dossiers/d-51',
                isRead: false,
                createdAt: '2026-12-26T01:00:00.000Z',
                updatedAt: '2026-12-26T01:00:00.000Z',
              },
            ],
            meta: { page: 1, pageSize: 50, total: 3, totalPages: 1 },
          };
        }

        return {
          data: [
            {
              id: 'n-1',
              organizationId: 'org-1',
              userId: 'u-1',
              title: 'Hồ sơ HS01 đã được phê duyệt',
              content: 'Đã duyệt xong',
              type: 'DOSSIER',
              linkUrl: '/dossiers/d-1',
              isRead: false,
              createdAt: '2026-12-26T02:00:00.000Z',
              updatedAt: '2026-12-26T02:00:00.000Z',
            },
          ],
          meta: { page: 1, pageSize: 50, total: 68, totalPages: 2 },
        };
      },
    );

    renderDrawer();

    await waitFor(() => {
      expect(screen.getByText('Hồ sơ HS01 đã được phê duyệt')).toBeInTheDocument();
    });

    // No Delete or Clear All controls anywhere in the drawer
    expect(screen.queryByRole('button', { name: /xóa/i })).not.toBeInTheDocument();

    // Displays total from server meta and 50-item cap caption
    expect(screen.getByText('68')).toBeInTheDocument();
    expect(screen.getByText('Hiển thị 50 thông báo gần nhất')).toBeInTheDocument();

    // Switching to "Chưa đọc" queries server with isRead: false, limit: 50
    fireEvent.click(screen.getByRole('tab', { name: /chưa đọc/i }));

    await waitFor(() => {
      expect(screen.getByText('Hồ sơ #51 chưa đọc')).toBeInTheDocument();
    });
    expect(notificationsService.getNotifications).toHaveBeenCalledWith(
      { isRead: false, limit: 50 },
      { signal: expect.anything() },
    );

    // Mark All as Read invokes PATCH /notifications/read-all
    fireEvent.click(screen.getByRole('button', { name: /đọc tất cả/i }));
    await waitFor(() => {
      expect(notificationsService.markAllAsRead).toHaveBeenCalledTimes(1);
    });
  });

  it('shows error state with retry button instead of empty state when fetch fails', async () => {
    (notificationsService.getNotifications as jest.Mock).mockRejectedValueOnce(
      new Error('Network error'),
    );

    renderDrawer();

    await waitFor(() => {
      expect(
        screen.getByText('Không thể tải danh sách thông báo'),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText('Chưa có thông báo nào')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /thử lại/i })).toBeInTheDocument();
  });

  it('marks unread item read on click and blocks unsafe external linkUrl', async () => {
    (notificationsService.getNotifications as jest.Mock).mockResolvedValue({
      data: [
        {
          id: 'n-evil',
          organizationId: 'org-1',
          userId: 'u-1',
          title: 'Thông báo kiểm tra link',
          content: 'Nội dung',
          type: 'SYSTEM',
          linkUrl: '//evil.example/phish',
          isRead: false,
          createdAt: '2026-12-26T02:00:00.000Z',
          updatedAt: '2026-12-26T02:00:00.000Z',
        },
        {
          id: 'n-safe',
          organizationId: 'org-1',
          userId: 'u-1',
          title: 'Thông báo hợp lệ',
          content: 'Mở hồ sơ',
          type: 'DOSSIER',
          linkUrl: '/dossiers/d-safe',
          isRead: false,
          createdAt: '2026-12-26T02:00:00.000Z',
          updatedAt: '2026-12-26T02:00:00.000Z',
        },
      ],
      meta: { page: 1, pageSize: 50, total: 2, totalPages: 1 },
    });

    renderDrawer();

    await waitFor(() => {
      expect(screen.getByText('Thông báo kiểm tra link')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Thông báo kiểm tra link'));
    await waitFor(() => {
      expect(notificationsService.markAsRead).toHaveBeenCalledWith('n-evil');
    });
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Thông báo hợp lệ'));
    await waitFor(() => {
      expect(notificationsService.markAsRead).toHaveBeenCalledWith('n-safe');
    });
    expect(mockPush).toHaveBeenCalledWith('/dossiers/d-safe');
  });

  it('uses structured domainType/action metadata without nested interactive buttons', async () => {
    (notificationsService.getNotifications as jest.Mock).mockResolvedValue({
      data: [
        {
          id: 'n-pay',
          organizationId: 'org-1',
          userId: 'u-1',
          title: 'Phiếu #01',
          content: 'Chi tiết chứng từ',
          type: 'PAYMENT',
          linkUrl: '/dossiers/d-pay',
          isRead: false,
          metadata: { dossierId: 'd-pay', action: 'CREATED' },
          createdAt: '2026-12-26T02:00:00.000Z',
          updatedAt: '2026-12-26T02:00:00.000Z',
        },
        {
          id: 'n-kpi',
          organizationId: 'org-1',
          userId: 'u-1',
          title: 'Chỉ tiêu Q4',
          content: 'Đã cập nhật tiến độ',
          type: 'KPI',
          linkUrl: '/kpi',
          isRead: false,
          metadata: { action: 'MANUAL_ACTUAL_UPDATED' },
          createdAt: '2026-12-26T02:05:00.000Z',
          updatedAt: '2026-12-26T02:05:00.000Z',
        },
      ],
      meta: { page: 1, pageSize: 50, total: 2, totalPages: 1 },
    });

    renderDrawer();

    await waitFor(() => {
      expect(screen.getByText('Phiếu #01')).toBeInTheDocument();
    });

    // Category badges come from domainType even when title has no Vietnamese keywords
    expect(screen.getByText('Thanh toán')).toBeInTheDocument();
    expect(screen.getByText('KPI')).toBeInTheDocument();

    // Ensure no <button> is nested inside another <button>
    const buttons = screen.getAllByRole('button');
    for (const button of buttons) {
      expect(button.parentElement?.closest('button')).toBeNull();
    }

    // Clicking sibling "Đánh dấu đã đọc" marks read without navigating
    const markReadButtons = screen.getAllByRole('button', {
      name: 'Đánh dấu đã đọc',
    });
    fireEvent.click(markReadButtons[0]);
    await waitFor(() => {
      expect(notificationsService.markAsRead).toHaveBeenCalledWith('n-pay');
    });
    expect(mockPush).not.toHaveBeenCalled();
  });
});
