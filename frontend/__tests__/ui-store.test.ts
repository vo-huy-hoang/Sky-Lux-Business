import { bindUIStoreCrossTabSync, useUIStore } from '../lib/stores/ui-store';

describe('useUIStore (Zustand Global UI Store)', () => {
  beforeEach(() => {
    localStorage.clear();
    // Reset state before each test
    useUIStore.setState({
      sidebarCollapsed: false,
      notificationsDrawerOpen: false,
      themeMode: 'light',
      activeModalId: null,
      notificationSoundEnabled: true,
    });
  });

  it('should initialize with default UI state', () => {
    const state = useUIStore.getState();
    expect(state.sidebarCollapsed).toBe(false);
    expect(state.notificationsDrawerOpen).toBe(false);
    expect(state.themeMode).toBe('light');
    expect(state.activeModalId).toBeNull();
    expect(state.notificationSoundEnabled).toBe(true);
  });

  it('should toggle sidebar collapsed state', () => {
    useUIStore.getState().toggleSidebar();
    expect(useUIStore.getState().sidebarCollapsed).toBe(true);

    useUIStore.getState().toggleSidebar();
    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
  });

  it('should set sidebar collapsed directly', () => {
    useUIStore.getState().setSidebarCollapsed(true);
    expect(useUIStore.getState().sidebarCollapsed).toBe(true);

    useUIStore.getState().setSidebarCollapsed(false);
    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
  });

  it('should toggle notifications drawer state', () => {
    useUIStore.getState().setNotificationsDrawerOpen(true);
    expect(useUIStore.getState().notificationsDrawerOpen).toBe(true);

    useUIStore.getState().setNotificationsDrawerOpen(false);
    expect(useUIStore.getState().notificationsDrawerOpen).toBe(false);
  });

  it('should set theme mode', () => {
    useUIStore.getState().setThemeMode('dark');
    expect(useUIStore.getState().themeMode).toBe('dark');

    useUIStore.getState().setThemeMode('light');
    expect(useUIStore.getState().themeMode).toBe('light');
  });

  it('should manage active modal id', () => {
    useUIStore.getState().openModal('CREATE_TASK_MODAL');
    expect(useUIStore.getState().activeModalId).toBe('CREATE_TASK_MODAL');

    useUIStore.getState().closeModal();
    expect(useUIStore.getState().activeModalId).toBeNull();
  });

  it('should manage connection status and reconnect attempts', () => {
    expect(useUIStore.getState().connectionStatus).toBe('connected');
    expect(useUIStore.getState().reconnectAttempt).toBe(0);

    useUIStore.getState().setConnectionStatus('reconnecting');
    useUIStore.getState().setReconnectAttempt(2);
    expect(useUIStore.getState().connectionStatus).toBe('reconnecting');
    expect(useUIStore.getState().reconnectAttempt).toBe(2);

    useUIStore.getState().setConnectionStatus('offline');
    expect(useUIStore.getState().connectionStatus).toBe('offline');

    useUIStore.getState().setConnectionStatus('connected');
    useUIStore.getState().setReconnectAttempt(0);
    expect(useUIStore.getState().connectionStatus).toBe('connected');
    expect(useUIStore.getState().reconnectAttempt).toBe(0);
  });

  it('should toggle, set, persist, and cross-tab sync notificationSoundEnabled', async () => {
    expect(useUIStore.getState().notificationSoundEnabled).toBe(true);

    useUIStore.getState().toggleNotificationSound();
    expect(useUIStore.getState().notificationSoundEnabled).toBe(false);

    const persisted = JSON.parse(localStorage.getItem('skylux-ui-storage') || '{}');
    expect(persisted.state?.notificationSoundEnabled).toBe(false);

    useUIStore.getState().setNotificationSoundEnabled(true);
    expect(useUIStore.getState().notificationSoundEnabled).toBe(true);

    // Simulate another tab muting sound via localStorage storage event
    const target = new EventTarget();
    const cleanup = bindUIStoreCrossTabSync(target);
    const updatedPayload = JSON.stringify({
      state: {
        sidebarCollapsed: false,
        themeMode: 'light',
        notificationSoundEnabled: false,
      },
      version: 0,
    });
    localStorage.setItem('skylux-ui-storage', updatedPayload);

    const storageEvent = new Event('storage') as StorageEvent;
    Object.defineProperty(storageEvent, 'key', { value: 'skylux-ui-storage' });
    Object.defineProperty(storageEvent, 'newValue', { value: updatedPayload });
    target.dispatchEvent(storageEvent);

    await Promise.resolve();
    expect(useUIStore.getState().notificationSoundEnabled).toBe(false);

    cleanup();
  });
});

