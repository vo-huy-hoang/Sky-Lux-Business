import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export type SSEStreamStatus = 'connected' | 'reconnecting' | 'offline' | 'reconnect_failed';

export interface UIState {
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  notificationsDrawerOpen: boolean;
  setNotificationsDrawerOpen: (open: boolean) => void;
  themeMode: 'light' | 'dark';
  setThemeMode: (mode: 'light' | 'dark') => void;
  activeModalId: string | null;
  openModal: (modalId: string) => void;
  closeModal: () => void;
  notificationSoundEnabled: boolean;
  toggleNotificationSound: () => void;
  setNotificationSoundEnabled: (enabled: boolean) => void;
  connectionStatus: SSEStreamStatus;
  setConnectionStatus: (status: SSEStreamStatus) => void;
  reconnectAttempt: number;
  setReconnectAttempt: (attempt: number) => void;
  reconnectTrigger: number;
  triggerReconnect: () => void;
}


export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      toggleSidebar: () =>
        set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setSidebarCollapsed: (collapsed: boolean) =>
        set({ sidebarCollapsed: collapsed }),
      notificationsDrawerOpen: false,
      setNotificationsDrawerOpen: (open: boolean) =>
        set({ notificationsDrawerOpen: open }),
      themeMode: 'light',
      setThemeMode: (mode: 'light' | 'dark') => set({ themeMode: mode }),
      activeModalId: null,
      openModal: (modalId: string) => set({ activeModalId: modalId }),
      closeModal: () => set({ activeModalId: null }),
      notificationSoundEnabled: true,
      toggleNotificationSound: () =>
        set((state) => ({
          notificationSoundEnabled: !state.notificationSoundEnabled,
        })),
      setNotificationSoundEnabled: (enabled: boolean) =>
        set({ notificationSoundEnabled: enabled }),
      connectionStatus: 'connected',
      setConnectionStatus: (status) => set({ connectionStatus: status }),
      reconnectAttempt: 0,
      setReconnectAttempt: (attempt) => set({ reconnectAttempt: attempt }),
      reconnectTrigger: 0,
      triggerReconnect: () =>
        set((state) => ({
          reconnectTrigger: state.reconnectTrigger + 1,
          connectionStatus: 'reconnecting',
          reconnectAttempt: 0,
        })),
    }),
    {
      name: 'skylux-ui-storage',

      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
        themeMode: state.themeMode,
        notificationSoundEnabled: state.notificationSoundEnabled,
      }),
    },
  ),
);

export function bindUIStoreCrossTabSync(
  target?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null,
): () => void {
  const eventTarget =
    target !== undefined
      ? target
      : typeof window !== 'undefined'
        ? window
        : null;
  if (!eventTarget) return () => {};

  const storageKey = useUIStore.persist.getOptions().name;
  const handleStorage = (event: Event) => {
    const storageEvent = event as StorageEvent;
    if (storageEvent.key === storageKey || storageEvent.key === null) {
      void useUIStore.persist.rehydrate();
    }
  };

  eventTarget.addEventListener('storage', handleStorage);
  return () => {
    eventTarget.removeEventListener('storage', handleStorage);
  };
}
