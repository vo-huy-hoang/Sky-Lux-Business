export const CUSTOMER_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const CUSTOMER_PHONE_FORMAT_REGEX = /^[0-9+\s().-]{8,20}$/;

export interface CustomerIdentityLike {
  id: string;
  displayName?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface CustomerIdentityMatcher {
  getPhoneMatches(phone?: string | null): readonly CustomerIdentityLike[];
  getEmailMatches(email?: string | null): readonly CustomerIdentityLike[];
  findReturningCustomer?(query: {
    name?: string | null;
    phone?: string | null;
    email?: string | null;
  }): CustomerIdentityLike | undefined;
}

export type CustomerContactMissingField = 'customerName' | 'phone' | 'email';

export const CUSTOMER_CONTACT_FIELD_LABELS: Record<
  CustomerContactMissingField,
  string
> = {
  customerName: 'tên khách hàng',
  phone: 'số điện thoại',
  email: 'email',
};

export interface CustomerContactError {
  code: 'INVALID_CUSTOMER_PHONE' | 'INVALID_CUSTOMER_EMAIL';
  message: string;
}

export type CustomerContactWarning =
  | {
      type: 'MISSING_CUSTOMER_CONTACT';
      message: string;
      missingFields?: CustomerContactMissingField[];
    }
  | {
      type: 'CUSTOMER_IDENTITY_CONFLICT';
      message: string;
      matchedField: 'phone' | 'email' | 'both';
      conflictingCustomerIds: string[];
      conflictingCustomerNames: string[];
    };

export interface EvaluatedCustomerContact {
  normalizedCustomerName: string;
  normalizedPhone: string;
  normalizedEmail: string;
  hasPhoneError: boolean;
  hasEmailError: boolean;
  resolvedPhone: string;
  resolvedEmail: string;
  errors: CustomerContactError[];
  warnings: CustomerContactWarning[];
  customerResolution?: {
    status: 'EXISTING' | 'NEW_TO_BE_CREATED';
    id?: string;
    name?: string;
  };
}

const EXCEL_PHONE_PREFIX_LABEL_REGEX =
  /^(?:SĐT|Số\s*ĐT|Số\s*điện\s*thoại|Điện\s*thoại|Mobile|Phone|Tel|Hotline)\s*[:：]?\s*/i;

const EXCEL_EMAIL_PREFIX_LABEL_REGEX =
  /^(?:Địa\s*chỉ\s*Email|E-?mail)\s*[:：]?\s*/i;

/**
 * Single helper for recovering 9-digit numeric Vietnamese phones whose leading '0'
 * was stripped by numeric Excel formatting (requires valid VN prefix [235789]).
 */
function recoverNineDigitVnPhone(digits: string): string | null {
  if (digits.length === 9 && /^[235789]/.test(digits)) {
    return `0${digits}`;
  }
  return null;
}

function normalizeVietnameseCountryCode(digits: string): string | null {
  if (!digits.startsWith('84')) return null;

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
  return null;
}

function isGroupedCurrencyThousands(textValue: string): boolean {
  return (
    (/^\d{1,3}(?:,\d{3})+$/.test(textValue) && textValue.endsWith(',000')) ||
    (/^\d{1,3}(?:\.\d{3})+$/.test(textValue) &&
      !textValue.startsWith('0') &&
      textValue.endsWith('.000'))
  );
}

/**
 * Canonical phone normalization shared across parser, identity index,
 * staging re-validator, and confirmation persistence.
 */
export function normalizeCustomerPhone(value?: string | number | null): string {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (!digits) return '';

  return (
    normalizeVietnameseCountryCode(digits) ??
    recoverNineDigitVnPhone(digits) ??
    digits
  );
}

export function normalizeCustomerEmail(value?: string | null): string {
  return String(value ?? '')
    .trim()
    .toLowerCase();
}

export function normalizeCustomerName(value?: string | null): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function isValidCustomerEmail(value?: string | null): boolean {
  const email = normalizeCustomerEmail(value);
  return Boolean(email && CUSTOMER_EMAIL_REGEX.test(email));
}

export function isValidCustomerPhone(value?: string | number | null): boolean {
  const raw = String(value ?? '').trim();
  if (!raw) return false;
  if (isGroupedCurrencyThousands(raw)) return false;
  if (!CUSTOMER_PHONE_FORMAT_REGEX.test(raw)) return false;
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return false;

  // Reject bare unprefixed 9-digit sums (e.g., 145800000 or 200000000) unless valid VN operator [235789]
  const hasExplicitPrefix =
    raw.startsWith('0') ||
    raw.startsWith('+') ||
    raw.startsWith('(0') ||
    raw.startsWith('(+');
  if (
    !hasExplicitPrefix &&
    digits.length === 9 &&
    (!recoverNineDigitVnPhone(digits) || digits.endsWith('000000'))
  ) {
    return false;
  }

  return true;
}

/**
 * Extracts and canonicalizes a phone number from an Excel cell value while
 * rejecting currency sums (such as `145,800,000`, `350.500.000`, or unlabeled `350000000`).
 */
export function extractPhoneFromExcelCell(
  rawValue: unknown,
  options: { allowNumericNineDigit: boolean },
): string {
  if (rawValue === undefined || rawValue === null) return '';

  if (typeof rawValue === 'number') {
    if (
      !Number.isFinite(rawValue) ||
      !Number.isInteger(rawValue) ||
      rawValue <= 0
    ) {
      return '';
    }
    const digits = String(rawValue);
    const vnFromCountry = normalizeVietnameseCountryCode(digits);
    if (vnFromCountry) {
      return vnFromCountry;
    }
    if (!options.allowNumericNineDigit) {
      return '';
    }
    return recoverNineDigitVnPhone(digits) ?? '';
  }

  const rawText = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!rawText) return '';

  // Reject formula totals, currencies, emails, multi-field header banners, and dates
  if (
    /[*=%@]/.test(rawText) ||
    rawText.includes('|') ||
    /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(rawText) ||
    /^\d{4}-\d{2}-\d{2}$/.test(rawText)
  ) {
    return '';
  }

  const withoutPrefix = rawText
    .replace(EXCEL_PHONE_PREFIX_LABEL_REGEX, '')
    .trim();
  if (!withoutPrefix || isGroupedCurrencyThousands(withoutPrefix)) {
    return '';
  }

  // Handle grouped numeric comma phone without leading 0 ONLY when labeled/explicit cell (e.g. "974,231,560")
  if (/^[1-9]\d{2},\d{3},\d{3}$/.test(withoutPrefix)) {
    if (!options.allowNumericNineDigit) return '';
    return recoverNineDigitVnPhone(withoutPrefix.replace(/\D/g, '')) ?? '';
  }

  if (!/^[0-9+\s().-]+$/.test(withoutPrefix)) {
    return '';
  }

  const digits = withoutPrefix.replace(/\D/g, '');
  const vnCountryNormalized = normalizeVietnameseCountryCode(digits);
  const hasExplicitPhonePrefix =
    withoutPrefix.startsWith('0') ||
    withoutPrefix.startsWith('+') ||
    withoutPrefix.startsWith('(0') ||
    withoutPrefix.startsWith('(+') ||
    Boolean(vnCountryNormalized);

  if (!hasExplicitPhonePrefix) {
    if (options.allowNumericNineDigit && !digits.endsWith('000000')) {
      return recoverNineDigitVnPhone(digits) ?? '';
    }
    return '';
  }

  const normalized = normalizeCustomerPhone(withoutPrefix);
  if (normalized.length < 9 || normalized.length > 15) {
    return '';
  }

  return normalized;
}

/**
 * Extracts a clean email address from an Excel cell value, stripping any
 * leading `Email:` / `Địa chỉ email:` label while skipping composite banners.
 */
export function extractEmailFromExcelCell(rawValue: unknown): string {
  const rawText = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!rawText || rawText.includes('|')) return '';

  const stripped = rawText.replace(EXCEL_EMAIL_PREFIX_LABEL_REGEX, '').trim();
  if (!stripped || /\s/.test(stripped)) return '';

  return CUSTOMER_EMAIL_REGEX.test(stripped)
    ? normalizeCustomerEmail(stripped)
    : '';
}

/**
 * Pure conflict evaluator shared across `CustomerIdentityIndex`, import worker,
 * and staging re-validator.
 */
export function evaluateIdentityConflict(params: {
  phoneMatches: readonly CustomerIdentityLike[];
  emailMatches: readonly CustomerIdentityLike[];
  phone?: string | null;
  email?: string | null;
  customerName?: string | null;
}): Extract<
  CustomerContactWarning,
  { type: 'CUSTOMER_IDENTITY_CONFLICT' }
> | null {
  const normPhone = normalizeCustomerPhone(params.phone);
  const normEmail = normalizeCustomerEmail(params.email);
  if (!normPhone && !normEmail) return null;

  const phoneMatches = params.phoneMatches || [];
  const emailMatches = params.emailMatches || [];

  const phoneIds = new Set(phoneMatches.map((c) => c.id));
  const emailIds = new Set(emailMatches.map((c) => c.id));
  const matchedIds = new Set([...phoneIds, ...emailIds]);
  if (!matchedIds.size) return null;

  const customerById = new Map<string, CustomerIdentityLike>();
  for (const c of phoneMatches) customerById.set(c.id, c);
  for (const c of emailMatches) customerById.set(c.id, c);

  const exactPairMatch =
    Boolean(normPhone) &&
    Boolean(normEmail) &&
    phoneIds.size === 1 &&
    emailIds.size === 1 &&
    [...phoneIds][0] === [...emailIds][0];

  const inputName = String(params.customerName ?? '').trim();

  if (exactPairMatch) {
    const matchedCustomer = phoneMatches[0];
    if (
      normalizeCustomerName(matchedCustomer.displayName) ===
      normalizeCustomerName(inputName)
    ) {
      return null;
    }

    return {
      type: 'CUSTOMER_IDENTITY_CONFLICT',
      matchedField: 'both',
      conflictingCustomerIds: [matchedCustomer.id],
      conflictingCustomerNames: [
        matchedCustomer.displayName || matchedCustomer.id,
      ],
      message: `Cảnh báo xung đột khách hàng: số điện thoại và email khớp khách hàng "${matchedCustomer.displayName}" nhưng tên trong file là "${inputName}". Không tự động gộp hồ sơ; hãy kiểm tra và chọn lại dữ liệu.`,
    };
  }

  // Returning single-channel match with identical normalized name and no contradicting
  // non-empty second contact field is a valid returning customer, not a conflict.
  const normInputName = normalizeCustomerName(inputName);
  if (normInputName && matchedIds.size >= 1) {
    const uniqueId = matchedIds.size === 1 ? [...matchedIds][0] : undefined;
    const singleMatched = uniqueId ? customerById.get(uniqueId) : undefined;
    const allSameName =
      Boolean(singleMatched) &&
      normalizeCustomerName(singleMatched?.displayName) === normInputName &&
      (!normPhone ||
        normalizeCustomerPhone(singleMatched?.phone) === normPhone) &&
      (!normEmail ||
        normalizeCustomerEmail(singleMatched?.email) === normEmail);
    if (allSameName) {
      return null;
    }
  }

  const matchedCustomers: CustomerIdentityLike[] = [];
  for (const id of matchedIds) {
    const customer = customerById.get(id);
    if (customer) matchedCustomers.push(customer);
  }

  const conflictingNames = matchedCustomers
    .map((customer) => customer.displayName || customer.id)
    .filter(Boolean);
  const formattedNames = conflictingNames.map((n) => `"${n}"`).join(', ');

  if (phoneMatches.length && emailMatches.length) {
    return {
      type: 'CUSTOMER_IDENTITY_CONFLICT',
      matchedField: 'both',
      conflictingCustomerIds: [...matchedIds],
      conflictingCustomerNames: conflictingNames,
      message: `Cảnh báo xung đột khách hàng: số điện thoại và email đang thuộc các khách hàng khác nhau (${formattedNames}). Không tự động gộp hồ sơ; hãy kiểm tra và chọn lại dữ liệu.`,
    };
  }

  const matchedField = phoneMatches.length ? 'phone' : 'email';
  const matchedFieldLabel = phoneMatches.length ? 'số điện thoại' : 'email';
  return {
    type: 'CUSTOMER_IDENTITY_CONFLICT',
    matchedField,
    conflictingCustomerIds: [...matchedIds],
    conflictingCustomerNames: conflictingNames,
    message: `Cảnh báo khách hàng: ${matchedFieldLabel} đã thuộc khách hàng ${formattedNames || 'khác'}, nhưng thông tin còn lại không khớp. Không tự động gộp hồ sơ; hãy kiểm tra và chọn lại dữ liệu.`,
  };
}

/**
 * Unified pure contact evaluation entry point producing canonical normalized fields,
 * validation errors, non-blocking warnings, and customer resolution.
 */
export function evaluateCustomerContact(params: {
  customerName?: string | null;
  phone?: string | number | null;
  email?: string | null;
  phoneLabel?: string;
  emailLabel?: string;
  identityIndex?: CustomerIdentityMatcher | null;
}): EvaluatedCustomerContact {
  const rawCustomerName = String(params.customerName ?? '').trim();
  const rawPhone =
    params.phone === undefined || params.phone === null
      ? ''
      : String(params.phone).trim();
  const rawEmail = String(params.email ?? '').trim();

  const errors: CustomerContactError[] = [];
  const phoneLabel = params.phoneLabel || 'Số điện thoại';
  const emailLabel = params.emailLabel || 'Email';

  if (rawEmail && !isValidCustomerEmail(rawEmail)) {
    errors.push({
      code: 'INVALID_CUSTOMER_EMAIL',
      message: `${emailLabel} không đúng định dạng email`,
    });
  }
  if (rawPhone && !isValidCustomerPhone(rawPhone)) {
    errors.push({
      code: 'INVALID_CUSTOMER_PHONE',
      message: `${phoneLabel} không đúng định dạng số điện thoại`,
    });
  }

  const hasEmailError = errors.some(
    (err) => err.code === 'INVALID_CUSTOMER_EMAIL',
  );
  const hasPhoneError = errors.some(
    (err) => err.code === 'INVALID_CUSTOMER_PHONE',
  );
  const normalizedPhone = hasPhoneError ? '' : normalizeCustomerPhone(rawPhone);
  const normalizedEmail = hasEmailError ? '' : normalizeCustomerEmail(rawEmail);
  const resolvedPhone = hasPhoneError ? rawPhone : normalizedPhone;
  const resolvedEmail = hasEmailError ? rawEmail : normalizedEmail;
  const warnings: CustomerContactWarning[] = [];

  const missingFields: CustomerContactMissingField[] = [];
  if (!rawCustomerName) missingFields.push('customerName');
  if (!rawPhone) missingFields.push('phone');
  if (!rawEmail) missingFields.push('email');

  if (missingFields.length > 0) {
    const missingLabels = missingFields.map(
      (field) => CUSTOMER_CONTACT_FIELD_LABELS[field],
    );
    warnings.push({
      type: 'MISSING_CUSTOMER_CONTACT',
      missingFields,
      message: `Khách hàng chưa có ${missingLabels.join(', ')}. Bạn vẫn có thể tiếp tục hoặc bổ sung trước khi xác nhận import.`,
    });
  }

  if (
    errors.length === 0 &&
    params.identityIndex &&
    (normalizedPhone || normalizedEmail)
  ) {
    const conflict = evaluateIdentityConflict({
      phoneMatches: params.identityIndex.getPhoneMatches(normalizedPhone),
      emailMatches: params.identityIndex.getEmailMatches(normalizedEmail),
      phone: normalizedPhone,
      email: normalizedEmail,
      customerName: rawCustomerName,
    });
    if (conflict) {
      warnings.push(conflict);
    }
  }

  let customerResolution: EvaluatedCustomerContact['customerResolution'];
  if (errors.length === 0 && params.identityIndex?.findReturningCustomer) {
    const matched = params.identityIndex.findReturningCustomer({
      name: rawCustomerName,
      phone: normalizedPhone,
      email: normalizedEmail,
    });
    customerResolution = matched
      ? {
          status: 'EXISTING',
          id: matched.id,
          name: matched.displayName || undefined,
        }
      : {
          status: 'NEW_TO_BE_CREATED',
        };
  }

  return {
    normalizedCustomerName: rawCustomerName,
    normalizedPhone,
    normalizedEmail,
    hasPhoneError,
    hasEmailError,
    resolvedPhone,
    resolvedEmail,
    errors,
    warnings,
    customerResolution,
  };
}

export function evaluateCustomerContactWarnings(params: {
  customerName?: string | null;
  phone?: string | null;
  email?: string | null;
  identityIndex?: CustomerIdentityMatcher | null;
}): CustomerContactWarning[] {
  return evaluateCustomerContact({
    customerName: params.customerName,
    phone: params.phone,
    email: params.email,
    identityIndex: params.identityIndex,
  }).warnings;
}
