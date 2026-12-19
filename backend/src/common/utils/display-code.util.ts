import { BadRequestException, ConflictException } from '@nestjs/common';
import { randomInt, randomUUID } from 'crypto';
import { EntityManager, EntityTarget, ObjectLiteral, Raw } from 'typeorm';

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

export function assertImmutableSystemCodeUnchanged(
  incomingCode?: string | null,
  currentCode?: string | null,
): void {
  if (
    incomingCode !== undefined &&
    incomingCode !== null &&
    normalizeDisplayCode(incomingCode) !== normalizeDisplayCode(currentCode)
  ) {
    throw new BadRequestException(
      'Mã hệ thống gốc là bất biến. Vui lòng sử dụng chức năng đổi mã hiển thị.',
    );
  }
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
  if (explicitDisplayCode !== undefined) {
    return validateDisplayCodeFormat(explicitDisplayCode);
  }
  const sanitized = normalizeDisplayCode(systemCode)
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, DISPLAY_CODE_MAX_LENGTH)
    .replace(/^[-_]+|[-_]+$/g, '');
  if (DISPLAY_CODE_REGEX.test(sanitized)) {
    return sanitized;
  }
  const padded = `${sanitized || 'CODE'}-001`
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, DISPLAY_CODE_MAX_LENGTH)
    .replace(/[-_]+$/g, '');
  return DISPLAY_CODE_REGEX.test(padded) ? padded : 'CODE-001';
}

export function rethrowIfDisplayCodeUniqueViolation(
  error: unknown,
  displayCode: string,
  entityLabel = 'Bản ghi',
): never | void {
  const pgError = error as {
    code?: string;
    constraint?: string;
    detail?: string;
    driverError?: {
      code?: string;
      constraint?: string;
      detail?: string;
    };
  } | null;
  const sqlState = pgError?.code ?? pgError?.driverError?.code;
  const constraint =
    pgError?.constraint ?? pgError?.driverError?.constraint ?? '';
  const detail = pgError?.detail ?? pgError?.driverError?.detail ?? '';

  if (
    sqlState === '23505' &&
    (constraint.includes('display_code') || detail.includes('display_code'))
  ) {
    throw new ConflictException(
      `${entityLabel} với mã hiển thị "${displayCode}" đã tồn tại trong tổ chức của bạn`,
    );
  }
}

export async function resolveUniqueDisplayCodeInManager<
  T extends ObjectLiteral & { id?: string },
>(
  manager: EntityManager,
  entityTarget: EntityTarget<T>,
  organizationId: string,
  baseDisplayCode: string,
  excludeId?: string,
): Promise<string> {
  const normalizedBase = buildInitialDisplayCode(baseDisplayCode);
  if (typeof manager?.findOne !== 'function') {
    return normalizedBase;
  }

  let candidate = normalizedBase;
  for (let attempt = 0; attempt < 8; attempt++) {
    const existing = await manager.findOne(entityTarget, {
      where: {
        organizationId,
        displayCode: Raw((alias) => `UPPER(${alias}) = UPPER(:displayCode)`, {
          displayCode: candidate,
        }),
      } as any,
    });
    if (!existing || (excludeId && existing.id === excludeId)) {
      return candidate;
    }
    const suffix = randomInt(1000, 9999);
    candidate = `${normalizedBase.slice(0, 35)}-${suffix}`
      .replace(/^[-_]+|[-_]+$/g, '')
      .slice(0, DISPLAY_CODE_MAX_LENGTH);
  }

  return `${normalizedBase.slice(0, 31)}-${randomUUID().slice(0, 8).toUpperCase()}`;
}
