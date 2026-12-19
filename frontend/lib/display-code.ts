export const DISPLAY_CODE_MIN_LENGTH = 3;
export const DISPLAY_CODE_MAX_LENGTH = 40;
export const DISPLAY_CODE_REGEX = /^[A-Z0-9](?:[A-Z0-9_-]{1,38}[A-Z0-9])$/;

export function normalizeDisplayCode(raw?: string | null): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase();
}

export function isValidDisplayCodeFormat(raw?: string | null): boolean {
  const normalized = normalizeDisplayCode(raw);
  return (
    normalized.length >= DISPLAY_CODE_MIN_LENGTH &&
    normalized.length <= DISPLAY_CODE_MAX_LENGTH &&
    DISPLAY_CODE_REGEX.test(normalized)
  );
}

export function getDisplayCode(entity?: {
  displayCode?: string | null;
  code?: string | null;
} | null): string {
  if (!entity) return '';
  return (entity.displayCode || entity.code || '').trim();
}

export interface DisplayCodeHistoryItem {
  id: string;
  organizationId: string;
  entityType: 'DOSSIER' | 'CUSTOMER';
  entityId: string;
  oldDisplayCode?: string | null;
  newDisplayCode: string;
  reason: string;
  changedBy?: string | null;
  changedByUser?: {
    id: string;
    fullName?: string;
    email?: string;
  } | null;
  entityStatusAtChange?: string | null;
  createdAt: string;
}

export interface UpdateDisplayCodePayload {
  displayCode: string;
  reason: string;
  version?: number;
}
