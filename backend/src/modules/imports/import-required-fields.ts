import { CUSTOMER_CONTACT_FIELD_LABELS, CustomerContactMissingField } from './customer-contact-policy';

export const IMPORT_MARKET_TYPES = ['NỘI ĐỊA', 'INBOUND', 'OUTBOUND'] as const;
export type ImportMarketType = (typeof IMPORT_MARKET_TYPES)[number];

export function normalizeImportMarketType(value: unknown): ImportMarketType | undefined {
  const text = String(value ?? '').trim().normalize('NFC').toLocaleUpperCase('vi-VN');
  return IMPORT_MARKET_TYPES.find((type) => type === text);
}

export function importMarketTypeCode(value: unknown): string | undefined {
  const type = normalizeImportMarketType(value);
  return type === 'NỘI ĐỊA' ? 'DOMESTIC' : type;
}

export function isMissingImportValue(value: unknown): boolean {
  const text = String(value ?? '').trim();
  return !text || text === '-';
}

export function evaluateImportRequirements(params: {
  customerName?: unknown;
  phone?: unknown;
  email?: unknown;
  marketType?: unknown;
}) {
  const fields: CustomerContactMissingField[] = ['customerName', 'phone', 'email'];
  const missingFields = fields.filter((field) => isMissingImportValue(params[field]));
  const marketType = normalizeImportMarketType(params.marketType);
  const warnings: Array<
    | { type: 'MISSING_REQUIRED_CUSTOMER_FIELDS'; missingFields: CustomerContactMissingField[]; message: string }
    | { type: 'INVALID_MARKET_TYPE'; message: string }
  > = [];
  if (missingFields.length) {
    warnings.push({
      type: 'MISSING_REQUIRED_CUSTOMER_FIELDS',
      missingFields,
      message: `Thiếu ${missingFields.map((field) => CUSTOMER_CONTACT_FIELD_LABELS[field]).join(', ')}. Vui lòng bổ sung đầy đủ trước khi import.`,
    });
  }
  if (!marketType) {
    warnings.push({
      type: 'INVALID_MARKET_TYPE',
      message: 'Loại hình bị thiếu hoặc không hợp lệ. Vui lòng chọn NỘI ĐỊA, INBOUND hoặc OUTBOUND.',
    });
  }
  return { marketType, marketTypeCode: importMarketTypeCode(marketType), warnings };
}

export function readImportMarketType(raw: Record<string, any>, mapping?: Record<string, any> | null): unknown {
  if (raw.__marketTypeName !== undefined) return raw.__marketTypeName;
  const key = mapping?.marketTypeColumn;
  if (key && raw[key] !== undefined) return raw[key];
  return raw['Loại hình'] ?? raw['LOẠI HÌNH'] ?? raw.marketTypeName ?? raw.marketType;
}
