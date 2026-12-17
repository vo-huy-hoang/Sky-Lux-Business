export const IMPORT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const IMPORT_PHONE_FORMAT_REGEX = /^[0-9+\s().-]{8,20}$/;

function isGroupedCurrencyThousands(raw: string): boolean {
  return (
    (/^\d{1,3}(?:,\d{3})+$/.test(raw) && raw.endsWith(',000')) ||
    (/^\d{1,3}(?:\.\d{3})+$/.test(raw) &&
      !raw.startsWith('0') &&
      raw.endsWith('.000'))
  );
}

function recoverNineDigitVnPhone(digits: string): string | null {
  if (digits.length === 9 && /^[235789]/.test(digits)) {
    return `0${digits}`;
  }
  return null;
}

export function normalizeImportPhoneInput(value?: string | null): string {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (!digits) return '';

  if (digits.startsWith('84')) {
    if (digits.length === 11 && /^[35789]/.test(digits[2])) {
      return `0${digits.slice(2)}`;
    }
    if (digits.length === 12 && digits[2] === '2') {
      return `0${digits.slice(2)}`;
    }
    if (
      (digits.length === 12 || digits.length === 13) &&
      digits[2] === '0' &&
      /^[235789]/.test(digits[3])
    ) {
      return digits.slice(2);
    }
  }

  return recoverNineDigitVnPhone(digits) ?? digits;
}

export function normalizeImportEmailInput(value?: string | null): string {
  return String(value ?? '').trim().toLowerCase();
}

export function isValidImportEmailInput(value?: string | null): boolean {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return true;
  return IMPORT_EMAIL_REGEX.test(trimmed);
}

export function isValidImportPhoneInput(value?: string | null): boolean {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return true;
  if (isGroupedCurrencyThousands(trimmed)) return false;
  if (!IMPORT_PHONE_FORMAT_REGEX.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return false;

  const hasExplicitPrefix =
    trimmed.startsWith('0') ||
    trimmed.startsWith('+') ||
    trimmed.startsWith('(0') ||
    trimmed.startsWith('(+');
  if (
    !hasExplicitPrefix &&
    digits.length === 9 &&
    (!recoverNineDigitVnPhone(digits) || digits.endsWith('000000'))
  ) {
    return false;
  }

  return true;
}
