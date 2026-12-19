import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { ConfirmImportResponse } from '@/types/import';

export interface ImportWizardState {
  currentSessionId: string | null;
  setCurrentSessionId: (sessionId: string | null) => void;
  confirmedResult: ConfirmImportResponse | null;
  setConfirmedResult: (result: ConfirmImportResponse | null) => void;
  activeFilterTab: 'ALL' | 'VALID' | 'ERROR';
  setActiveFilterTab: (tab: 'ALL' | 'VALID' | 'ERROR') => void;
  page: number;
  setPage: (page: number) => void;
  pageSize: number;
  setPageSize: (size: number) => void;
  resetSession: () => void;
}

export const useImportWizardStore = create<ImportWizardState>()(
  persist(
    (set) => ({
      currentSessionId: null,
      setCurrentSessionId: (sessionId) =>
        set((state) =>
          state.currentSessionId === sessionId
            ? state
            : {
                currentSessionId: sessionId,
                confirmedResult: null,
                page: 1,
              },
        ),
      confirmedResult: null,
      setConfirmedResult: (result) => set({ confirmedResult: result }),
      activeFilterTab: 'ALL',
      setActiveFilterTab: (tab) => set({ activeFilterTab: tab, page: 1 }),
      page: 1,
      setPage: (page) => set({ page }),
      pageSize: 10,
      setPageSize: (size) => set({ pageSize: size, page: 1 }),
      resetSession: () =>
        set({
          currentSessionId: null,
          confirmedResult: null,
          activeFilterTab: 'ALL',
          page: 1,
          pageSize: 10,
        }),
    }),
    {
      name: 'skylux-import-wizard-storage',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
