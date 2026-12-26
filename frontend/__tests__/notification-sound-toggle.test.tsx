import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationSoundToggle } from '@/components/layout/NotificationSoundToggle';
import { MainHeader } from '@/components/layout/MainHeader';
import { SuperAdminWorkspace } from '@/components/super-admin/SuperAdminWorkspace';
import { bindUIStoreCrossTabSync, useUIStore } from '@/lib/stores/ui-store';
import { useAuthStore } from '@/lib/stores/auth-store';
import { notificationSound } from '@/lib/notification-sound';

const mockPush = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/dashboard',
}));

jest.mock('@/hooks/useNotificationsRealtime', () => ({
  useUnreadNotificationsCountQuery: () => ({ data: { unreadCount: 2 } }),
}));

jest.mock('@/components/ui', () => ({
  BrandLogo: () => <span data-testid="brand-logo">OPTRIP</span>,
}));

function renderWithQueryClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

function assertHeaderNotificationSoundIntegration(container: HTMLElement) {
  const bellBtn = screen.getByRole('button', { name: 'Thông báo' });
  const soundBtn = screen.getByRole('button', { name: 'Âm thanh thông báo' });

  expect(bellBtn).toBeInTheDocument();
  expect(soundBtn).toBeInTheDocument();
  expect(soundBtn).toHaveAttribute('aria-pressed', 'true');
  expect(container.querySelector('.anticon-sound')).toBeInTheDocument();

  // Bell badge wrapper and sound toggle live in the same immediate control group
  const bellGroup = bellBtn.closest('.ant-badge')?.parentElement;
  expect(bellGroup).not.toBeNull();
  expect(bellGroup).toContainElement(soundBtn);

  fireEvent.click(soundBtn);
  expect(useUIStore.getState().notificationSoundEnabled).toBe(false);
  expect(soundBtn).toHaveAttribute('aria-pressed', 'false');
  expect(container.querySelector('.anticon-muted')).toBeInTheDocument();
  expect(useUIStore.getState().notificationsDrawerOpen).toBe(false);
}

describe('Ticket 02: Header NotificationSoundToggle (MainHeader & SuperAdminWorkspace)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    useUIStore.setState({
      sidebarCollapsed: false,
      notificationsDrawerOpen: false,
      themeMode: 'light',
      activeModalId: null,
      notificationSoundEnabled: true,
      connectionStatus: 'connected',
      reconnectAttempt: 0,
    });
    useAuthStore.setState({
      user: {
        id: 'u-1',
        organizationId: 'org-1',
        employeeCode: 'EMP01',
        fullName: 'Nguyễn Văn A',
        email: 'a@skylux.vn',
        roles: ['SALES'],
        permissions: ['dashboard.sales'],
      },
      isAuthenticated: true,
      hasHydrated: true,
    });
  });

  it('toggles between unmuted (SoundOutlined) and muted (MutedOutlined), shows focus/hover tooltip, and silently unlocks on unmute', async () => {
    const unlockSpy = jest
      .spyOn(notificationSound, 'unlock')
      .mockResolvedValue(true);
    const playSpy = jest
      .spyOn(notificationSound, 'playForNotification')
      .mockResolvedValue(true);

    try {
      const { container } = render(<NotificationSoundToggle />);

      const toggleBtn = screen.getByRole('button', {
        name: 'Âm thanh thông báo',
      });
      expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
      expect(container.querySelector('.anticon-sound')).toBeInTheDocument();
      expect(container.querySelector('.anticon-muted')).not.toBeInTheDocument();

      // Focus triggers accessible tooltip text
      fireEvent.focus(toggleBtn);
      await waitFor(() => {
        expect(screen.getByRole('tooltip')).toHaveTextContent(
          'Tắt âm thanh thông báo',
        );
      });

      // Click to mute
      fireEvent.click(toggleBtn);
      expect(useUIStore.getState().notificationSoundEnabled).toBe(false);
      expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
      expect(container.querySelector('.anticon-muted')).toBeInTheDocument();
      expect(unlockSpy).not.toHaveBeenCalled();
      expect(playSpy).not.toHaveBeenCalled();

      await waitFor(() => {
        expect(screen.getByRole('tooltip')).toHaveTextContent(
          'Bật âm thanh thông báo',
        );
      });

      // Click to unmute -> unlocks silently, NEVER plays a test chime
      fireEvent.click(toggleBtn);
      expect(useUIStore.getState().notificationSoundEnabled).toBe(true);
      expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
      expect(container.querySelector('.anticon-sound')).toBeInTheDocument();
      expect(unlockSpy).toHaveBeenCalledTimes(1);
      expect(playSpy).not.toHaveBeenCalled();
    } finally {
      unlockSpy.mockRestore();
      playSpy.mockRestore();
    }
  });

  it('reflects cross-tab mute changes triggered via storage events', async () => {
    const target = new EventTarget();
    const unbind = bindUIStoreCrossTabSync(target);
    const storageKey = useUIStore.persist.getOptions().name ?? 'skylux-ui-storage';

    try {
      render(<NotificationSoundToggle />);
      const toggleBtn = screen.getByRole('button', {
        name: 'Âm thanh thông báo',
      });
      expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');

      const mutedPayload = JSON.stringify({
        state: {
          sidebarCollapsed: false,
          themeMode: 'light',
          notificationSoundEnabled: false,
        },
        version: 0,
      });
      localStorage.setItem(storageKey, mutedPayload);

      await act(async () => {
        const storageEvent = new Event('storage') as StorageEvent;
        Object.defineProperty(storageEvent, 'key', { value: storageKey });
        Object.defineProperty(storageEvent, 'newValue', {
          value: mutedPayload,
        });
        target.dispatchEvent(storageEvent);
      });

      expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    } finally {
      unbind();
    }
  });

  it('renders sound toggle right beside notification bell in MainHeader without opening drawer on toggle', () => {
    const { container } = renderWithQueryClient(
      <MainHeader
        routeMeta={{ title: 'Bảng điều khiển', subtitle: 'Tổng quan' }}
        userCtx={{
          roles: ['SALES'],
          permissions: ['dashboard.sales'],
          isSales: true,
          isOperator: false,
          isCeoAdmin: false,
          isSuperAdmin: false,
        }}
      />,
    );

    assertHeaderNotificationSoundIntegration(container);
  });

  it('renders sound toggle right beside notification bell in SuperAdminWorkspace without opening drawer on toggle', () => {
    const { container } = renderWithQueryClient(
      <SuperAdminWorkspace
        routeMeta={{ title: 'Tổng quan', subtitle: 'Quản trị hệ thống' }}
        userCtx={{
          roles: ['SUPER_ADMIN'],
          permissions: ['*'],
          isSales: false,
          isOperator: false,
          isCeoAdmin: false,
          isSuperAdmin: true,
        }}
      >
        <div>Workspace Content</div>
      </SuperAdminWorkspace>,
    );

    assertHeaderNotificationSoundIntegration(container);
  });
});
