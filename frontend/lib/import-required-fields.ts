import type { ImportRow } from '@/types/import';

export const IMPORT_MARKET_TYPES = ['NỘI ĐỊA', 'INBOUND', 'OUTBOUND'] as const;

export function normalizeImportMarketType(value: unknown) {
  const text = String(value ?? '').trim().normalize('NFC').toLocaleUpperCase('vi-VN');
  return IMPORT_MARKET_TYPES.find((type) => type === text);
}

export function getImportRequiredWarnings(row: ImportRow, mapping?: Record<string, any>) {
  const raw = row.rawData || {};
  const missing = [
    [raw[mapping?.customerNameColumn || 'Tên khách hàng'] ?? raw.customerName, 'tên khách hàng'],
    [raw[mapping?.phoneColumn || 'Số điện thoại'] ?? raw['Số ĐT'] ?? raw.phone, 'số điện thoại'],
    [raw[mapping?.emailColumn || 'Email'] ?? raw.email, 'email'],
  ].filter(([value]) => !String(value ?? '').trim() || String(value).trim() === '-')
    .map(([, label]) => String(label));
  const marketType = raw.__marketTypeName ?? (mapping?.marketTypeColumn ? raw[mapping.marketTypeColumn] : undefined) ?? raw['Loại hình'] ?? raw['LOẠI HÌNH'] ?? raw.marketTypeName ?? raw.marketType;
  const warnings: string[] = [];
  if (missing.length) warnings.push(`Thiếu ${missing.join(', ')}. Vui lòng bổ sung đầy đủ trước khi import.`);
  if (!normalizeImportMarketType(marketType)) {
    warnings.push('Loại hình bị thiếu hoặc không hợp lệ. Vui lòng chọn NỘI ĐỊA, INBOUND hoặc OUTBOUND.');
  }
  return warnings;
}
