import { BadRequestException } from '@nestjs/common';

export const DISPLAY_CODE_MIN_LENGTH = 3;
export const DISPLAY_CODE_MAX_LENGTH = 40;
export const DISPLAY_CODE_REGEX = /^[A-Z0-9](?:[A-Z0-9_-]{1,38}[A-Z0-9])$/;
export const DISPLAY_CODE_REASON_MIN_LENGTH = 3;
export const DISPLAY_CODE_REASON_MAX_LENGTH = 500;

export function normalizeDisplayCode(raw?: string | null): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase();
}

export function validateDisplayCodeFormat(raw?: string | null): string {
  const normalized = normalizeDisplayCode(raw);
  if (
    normalized.length < DISPLAY_CODE_MIN_LENGTH ||
    normalized.length > DISPLAY_CODE_MAX_LENGTH ||
    !DISPLAY_CODE_REGEX.test(normalized)
  ) {
    throw new BadRequestException(
      `Mã hiển thị "${raw ?? ''}" không hợp lệ. Quy tắc: dài từ ${DISPLAY_CODE_MIN_LENGTH} đến ${DISPLAY_CODE_MAX_LENGTH} ký tự, chỉ gồm chữ in hoa (A-Z), số (0-9), gạch ngang (-) hoặc gạch dưới (_), bắt đầu và kết thúc bằng chữ hoặc số.`,
    );
  }
  return normalized;
}

export function normalizeDisplayCodeReason(raw?: string | null): string {
  const trimmed = String(raw ?? '').trim();
  if (trimmed.length < DISPLAY_CODE_REASON_MIN_LENGTH) {
    throw new BadRequestException(
      `Vui lòng nhập lý do thay đổi mã hiển thị (tối thiểu ${DISPLAY_CODE_REASON_MIN_LENGTH} ký tự) để lưu vết kiểm toán và đối soát kế toán.`,
    );
  }
  if (trimmed.length > DISPLAY_CODE_REASON_MAX_LENGTH) {
    throw new BadRequestException(
      `Lý do thay đổi mã hiển thị không được vượt quá ${DISPLAY_CODE_REASON_MAX_LENGTH} ký tự.`,
    );
  }
  return trimmed;
}

export function buildInitialDisplayCode(
  systemCode: string,
  explicitDisplayCode?: string,
): string {
  if (explicitDisplayCode !== undefined && explicitDisplayCode.trim() !== '') {
    return validateDisplayCodeFormat(explicitDisplayCode);
  }
  const sanitized = normalizeDisplayCode(systemCode)
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, DISPLAY_CODE_MAX_LENGTH)
    .replace(/[-_]+$/g, '');
  if (DISPLAY_CODE_REGEX.test(sanitized)) {
    return sanitized;
  }
  return normalizeDisplayCode(systemCode).slice(0, 50) || systemCode;
}
