import { themeTokens } from '@/lib/theme/tokens.config';

export enum DossierStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  IN_REVIEW = 'IN_REVIEW',
  NEED_CHANGES = 'NEED_CHANGES',
  RESUBMITTED = 'RESUBMITTED',
  EDITING = 'EDITING',
  APPROVED = 'APPROVED',
  COMPLETED = 'COMPLETED',
  LOCKED = 'LOCKED',
  CANCELLED = 'CANCELLED',
  REJECTED = 'REJECTED',
  SUPERSEDED = 'SUPERSEDED',
}

export interface DossierStatusMetaItem {
  label: string;
  className: string;
  color: string;
  dotColor: string;
  bg?: string;
  step: number;
}

export const DOSSIER_STATUS_METADATA: Record<string, DossierStatusMetaItem> = {
  [DossierStatus.DRAFT]: {
    label: 'Mới nhập',
    className: 'skylux-status-info',
    color: themeTokens.neutral.textSoft,
    dotColor: 'bg-slate-400',
    bg: 'text-slate-600',
    step: 1,
  },
  [DossierStatus.SUBMITTED]: {
    label: 'Đã gửi duyệt',
    className: 'skylux-status-purple',
    color: themeTokens.semantic.purple.main,
    dotColor: 'bg-purple-500',
    bg: 'text-purple-700',
    step: 2,
  },
  [DossierStatus.RESUBMITTED]: {
    label: 'Đã gửi lại',
    className: 'skylux-status-purple',
    color: themeTokens.semantic.purple.main,
    dotColor: 'bg-purple-500',
    bg: 'text-purple-700',
    step: 2,
  },
  [DossierStatus.IN_REVIEW]: {
    label: 'Đang xử lý',
    className: 'skylux-status-warning',
    color: themeTokens.brand.gold.main,
    dotColor: 'bg-amber-500',
    bg: 'text-amber-700',
    step: 3,
  },
  [DossierStatus.NEED_CHANGES]: {
    label: 'Cần bổ sung',
    className: 'skylux-status-purple',
    color: themeTokens.semantic.info.main,
    dotColor: 'bg-purple-400',
    bg: 'text-purple-700',
    step: 2,
  },
  [DossierStatus.EDITING]: {
    label: 'Đang sửa',
    className: 'skylux-status-warning',
    color: themeTokens.brand.gold.strong,
    dotColor: 'bg-amber-400',
    bg: 'text-amber-700',
    step: 1,
  },
  [DossierStatus.APPROVED]: {
    label: 'Đã duyệt',
    className: 'skylux-status-valid',
    color: themeTokens.semantic.success.main,
    dotColor: 'bg-emerald-500',
    bg: 'text-emerald-700',
    step: 4,
  },
  [DossierStatus.COMPLETED]: {
    label: 'Hoàn thành',
    className: 'skylux-status-valid',
    color: themeTokens.semantic.success.dark,
    dotColor: 'bg-emerald-600',
    bg: 'text-emerald-800',
    step: 5,
  },
  [DossierStatus.LOCKED]: {
    label: 'Đã khóa',
    className: 'skylux-status-danger',
    color: themeTokens.semantic.danger.strong,
    dotColor: 'bg-rose-500',
    bg: 'text-rose-700',
    step: 6,
  },
  [DossierStatus.CANCELLED]: {
    label: 'Đã hủy',
    className: 'skylux-status-danger',
    color: themeTokens.semantic.danger.main,
    dotColor: 'bg-rose-400',
    bg: 'text-rose-600',
    step: 0,
  },
  [DossierStatus.REJECTED]: {
    label: 'Từ chối',
    className: 'skylux-status-danger',
    color: themeTokens.semantic.danger.main,
    dotColor: 'bg-rose-500',
    bg: 'text-rose-700',
    step: 0,
  },
  [DossierStatus.SUPERSEDED]: {
    label: 'Đã thay thế',
    className: 'skylux-status-info',
    color: themeTokens.neutral.textMuted,
    dotColor: 'bg-slate-400',
    bg: 'text-slate-500',
    step: 4,
  },
};

const DEFAULT_STATUS_META: DossierStatusMetaItem = {
  label: 'Chưa rõ',
  className: 'skylux-status-info',
  color: themeTokens.neutral.textMuted,
  dotColor: 'bg-slate-400',
  bg: 'text-slate-500',
  step: 0,
};

/**
 * Returns canonical metadata for any dossier status (pure in-process domain helper).
 * Always returns a valid object even for null/undefined/unknown input.
 */
export function getDossierStatusMeta(status?: string | null): DossierStatusMetaItem {
  if (!status) return DEFAULT_STATUS_META;
  const normalized = status.toUpperCase();
  const found = DOSSIER_STATUS_METADATA[normalized];
  if (found) return found;
  return {
    ...DEFAULT_STATUS_META,
    label: status,
  };
}
