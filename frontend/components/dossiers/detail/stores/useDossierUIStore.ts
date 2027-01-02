import { create } from 'zustand';
import { DossierWorkflowAction } from '../types';

export type DossierFocusSection = 'revenue' | 'cost' | null;

export const DOSSIER_DETAIL_TAB_KEYS = [
  'overview',
  'payments',
  'documents',
  'discussion',
  'change-requests',
] as const;

export type DossierDetailTabKey = (typeof DOSSIER_DETAIL_TAB_KEYS)[number];

const VALID_CANONICAL_TABS = new Set<string>(DOSSIER_DETAIL_TAB_KEYS);

/**
 * Normalizes tab keys (including legacy `?tab=revenue` / `?tab=cost` deep links)
 * into the canonical 5-tab architecture while preserving target section focus.
 */
export function resolveDossierTabTarget(tab?: string | null): {
  activeTab: DossierDetailTabKey;
  focusSection: DossierFocusSection;
} {
  if (tab === 'cost') {
    return { activeTab: 'overview', focusSection: 'cost' };
  }
  if (tab === 'revenue') {
    return { activeTab: 'overview', focusSection: 'revenue' };
  }
  if (tab && VALID_CANONICAL_TABS.has(tab)) {
    return { activeTab: tab as DossierDetailTabKey, focusSection: null };
  }
  return { activeTab: 'overview', focusSection: null };
}

export interface DossierUIState {
  modalAction: DossierWorkflowAction;
  actionNote: string;
  activeTab: string;
  focusSection: DossierFocusSection;
  visitedTabs: Record<string, boolean>;
  setModalAction: (action: DossierWorkflowAction) => void;
  setActionNote: (note: string) => void;
  resetModal: () => void;
  setActiveTab: (tab: string) => void;
  clearFocusSection: () => void;
  markTabVisited: (tab: string) => void;
  resetUIState: () => void;
}

export const useDossierUIStore = create<DossierUIState>()((set) => ({
  modalAction: null,
  actionNote: '',
  activeTab: 'overview',
  focusSection: null,
  visitedTabs: { overview: true },
  setModalAction: (action) => set({ modalAction: action }),
  setActionNote: (note) => set({ actionNote: note }),
  resetModal: () => set({ modalAction: null, actionNote: '' }),
  setActiveTab: (tab) =>
    set((state) => {
      const { activeTab, focusSection } = resolveDossierTabTarget(tab);
      return {
        activeTab,
        focusSection,
        visitedTabs: {
          ...(state.visitedTabs || { overview: true }),
          [activeTab]: true,
        },
      };
    }),
  clearFocusSection: () => set({ focusSection: null }),
  markTabVisited: (tab) =>
    set((state) => {
      const { activeTab } = resolveDossierTabTarget(tab);
      if (state.visitedTabs?.[activeTab]) {
        return state;
      }
      return {
        visitedTabs: {
          ...(state.visitedTabs || { overview: true }),
          [activeTab]: true,
        },
      };
    }),
  resetUIState: () =>
    set({
      modalAction: null,
      actionNote: '',
      activeTab: 'overview',
      focusSection: null,
      visitedTabs: { overview: true },
    }),
}));
