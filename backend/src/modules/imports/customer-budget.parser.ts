import { DEFAULT_FINANCIAL_TAX_RATES, type FinancialTaxRates } from '../../common/utils/financial-tax-settings.util';
import * as xlsx from 'xlsx';
import {
  extractScheduleDatesFromWorkbookSheet,
  isBirthDateLabel,
  normalizeCalendarDate,
} from './schedule-date-extractor';
import {
  extractEmailFromExcelCell,
  extractPhoneFromExcelCell,
} from './customer-contact-policy';
import {
  EXCEL_VAT_DIVISOR,
  RECONCILIATION_MISMATCH_THRESHOLD,
  calculateWorkbookGrossAmount,
  reconcileEstimateValuation,
  ValuationLineInput,
} from '../../common/utils/estimate-valuation.util';
import { formatVnd } from '../../common/utils/formatters.util';
import type { ReconciliationResolution } from './imported-budget-payload.types';
import { importMarketTypeCode } from './import-required-fields';

export { EXCEL_VAT_DIVISOR };

export const CUSTOMER_BUDGET_FORMAT = 'SKYLUX_CUSTOMER_BUDGET';

export interface CustomerBudgetLine {
  description: string;
  supplierName?: string;
  supplierId?: string;
  categoryName?: string;
  serviceCategoryCode?: string;
  quantity: number;
  multiplier: number;
  unitPrice: number;
  vatRate: number;
  sourceAmount: number;
  calculatedAmount?: number;
  isTamperedFormula?: boolean;
  note?: string;
  sortOrder: number;
}

export interface FinancialReconciliation {
  calculatedRevenue: number;
  calculatedCost: number;
  calculatedGrossProfit: number;
  calculatedProfitMarginPercent: number;
  revenueDelta: number;
  costDelta: number;
  profitDelta: number;
  status: 'MATCHED' | 'ROUNDING_TOLERANCE' | 'MISMATCH';
  warnings: string[];
}

export interface CustomerBudgetParseOptions {
  defaultSectionIVatRate?: number;
  financialTaxRates?: FinancialTaxRates;
}

export interface ParsedCustomerBudgetRow {
  'Mã hồ sơ': string;
  'Tên hồ sơ': string;
  'Mã khách hàng': string;
  'Tên khách hàng': string;
  'Số điện thoại': string;
  Email: string;
  'Ngày sinh nhật': string;
  'Tuyến đường': string;
  'Ngày bắt đầu': string;
  'Ngày kết thúc': string;
  tourDuration: string;
  'Mức độ ưu tiên': string;
  __importFormat: typeof CUSTOMER_BUDGET_FORMAT;
  __businessLineCode: string;
  __businessLineName: string;
  __marketTypeCode: string;
  __marketTypeName: string;
  __revenueLines: Array<{
    description: string;
    passengerTypeCode: string;
    quantity: number;
    unitCode: string;
    unitPrice: number;
    vatRate: number;
    sortOrder: number;
  }>;
  __costLines: CustomerBudgetLine[];
  __sourceSummary: {
    totalRevenue?: number;
    totalCost?: number;
    totalProfit?: number;
    profitRate?: number;
  };
  __financialReconciliation?: FinancialReconciliation;
  __reconciliationResolution?: ReconciliationResolution;
}

function text(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value.trim();
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value).trim();
  }
  return '';
}

function number(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Number(text(value).replace(/,/g, ''));
  return Number.isFinite(parsed) && text(value) !== '' ? parsed : undefined;
}

function slug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toUpperCase();
}

function formatDateCode(dateStr: string): string {
  if (!dateStr) return 'IMPORT';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const [year, month, day] = parts;
    const shortYear = year.slice(-2);
    return `${day.padStart(2, '0')}${month.padStart(2, '0')}${shortYear}`;
  }
  return dateStr.replace(/\D/g, '').slice(0, 6) || 'IMPORT';
}

function serviceCategoryCode(
  categoryName: string,
  description: string,
): string {
  const value = `${categoryName} ${description}`.toUpperCase();
  if (value.includes('VÉ THAM QUAN')) return 'ENTRANCE_FEE';
  if (value.includes('KHÁCH SẠN')) return 'HOTEL';
  if (value.includes('ĂN UỐNG')) return 'RESTAURANT';
  if (value.includes('VẬN CHUYỂN')) return 'TRANSPORT';
  if (value.includes('HƯỚNG DẪN')) return 'GUIDE';
  if (value.includes('BẢO HIỂM')) return 'VISA_INSURANCE';
  return 'OTHER';
}

export function businessLineCode(value: string, marketType: string): string {
  const normalizedValue = value.toUpperCase();
  const normalizedMarketType = marketType.toUpperCase();

  // The Excel template stores the business line and market type separately.
  // Do not let a market type such as INBOUND overwrite an explicit line such
  // as SỰ KIỆN.
  if (normalizedValue.includes('SỰ KIỆN') || normalizedValue.includes('MICE')) {
    return 'MICE';
  }
  if (normalizedValue.includes('VÉ')) {
    return 'TICKET_VISA';
  }

  if (normalizedMarketType.includes('OUTBOUND')) return 'TOUR_OUTBOUND';
  if (normalizedMarketType.includes('INBOUND')) return 'TOUR_INBOUND';
  return 'TOUR_DOMESTIC';
}

function isCategoryMarker(value: unknown): boolean {
  return /^\d+\.\d+$/.test(text(value));
}

interface RevenueDefinition {
  label: string;
  code: string;
  keywords: string[];
  pattern: RegExp;
}

const REVENUE_DEFINITIONS: RevenueDefinition[] = [
  {
    label: 'Người lớn',
    code: 'ADULT',
    keywords: ['NGƯỜI LỚN', 'NL'],
    pattern: /NGƯỜI\s*LỚN|\bNL\b/i,
  },
  {
    label: 'Trẻ em 70%',
    code: 'CHILD',
    keywords: ['70%'],
    pattern: /70%/i,
  },
  {
    label: 'Trẻ em 50%',
    code: 'CHILD',
    keywords: ['50%'],
    pattern: /50%/i,
  },
  {
    label: 'Trẻ em miễn phí',
    code: 'CHILD',
    keywords: ['MIỄN PHÍ', 'FREE'],
    pattern: /(?<!\d)0%|MIỄN\s*PHÍ|FREE|EM\s*BÉ/i,
  },
];

interface RevenueColumnMap {
  headerRow: number;
  colQty?: number;
  colPrice?: number;
  colAmount?: number;
}

function matchesAnyRevenueDefinition(rowText: string): boolean {
  return REVENUE_DEFINITIONS.some((def) => def.pattern.test(rowText));
}

function detectRevenueHeaderColumns(
  sheet: xlsx.WorkSheet,
  costHeaderRow: number,
  maxCol: number,
): RevenueColumnMap | undefined {
  let bestMap: RevenueColumnMap | undefined;
  let bestMatchCount = 0;

  for (let r = 0; r < costHeaderRow; r++) {
    let rowText = '';
    let colQty: number | undefined;
    let colPrice: number | undefined;
    let colAmount: number | undefined;

    for (let c = 0; c <= maxCol; c++) {
      const addr = xlsx.utils.encode_cell({ r, c });
      const val = text(sheet[addr]?.v).toUpperCase();
      if (!val) continue;
      rowText += ' ' + val;

      if (matchesAnyRevenueDefinition(val)) continue;

      if (
        colQty === undefined &&
        (val === 'SL' || val.startsWith('SL ') || val.includes('SỐ LƯỢNG'))
      ) {
        colQty = c;
      } else if (colPrice === undefined && val.includes('ĐƠN GIÁ')) {
        colPrice = c;
      } else if (
        colAmount === undefined &&
        (val.includes('THÀNH TIỀN') ||
          val.includes('GIÁ TIỀN') ||
          val.includes('SỐ TIỀN'))
      ) {
        colAmount = c;
      }
    }

    if (matchesAnyRevenueDefinition(rowText)) continue;

    const matchCount =
      (colQty !== undefined ? 1 : 0) +
      (colPrice !== undefined ? 1 : 0) +
      (colAmount !== undefined ? 1 : 0);

    if (matchCount >= 2 && matchCount > bestMatchCount) {
      bestMatchCount = matchCount;
      bestMap = { headerRow: r, colQty, colPrice, colAmount };
    }
  }

  return bestMap;
}

function buildRevenueLine(
  def: RevenueDefinition,
  sortOrder: number,
  resolved: { quantity: number; unitPrice: number },
): ParsedCustomerBudgetRow['__revenueLines'][number] {
  return {
    description: def.label,
    passengerTypeCode: def.code,
    quantity: resolved.quantity,
    unitCode: 'PAX',
    unitPrice: resolved.unitPrice,
    vatRate: 0,
    sortOrder,
  };
}

function resolveRevenueLineFromHeader(
  numCells: Array<{ c: number; v: number }>,
  headerMap: RevenueColumnMap,
): { quantity: number; unitPrice: number } | undefined {
  const byCol = new Map<number, number>();
  for (const nc of numCells) {
    byCol.set(nc.c, nc.v);
  }

  let quantity =
    headerMap.colQty !== undefined ? byCol.get(headerMap.colQty) : undefined;
  const priceVal =
    headerMap.colPrice !== undefined
      ? byCol.get(headerMap.colPrice)
      : undefined;
  const amountVal =
    headerMap.colAmount !== undefined
      ? byCol.get(headerMap.colAmount)
      : undefined;

  if (quantity === undefined && headerMap.colQty === undefined) {
    const qtyCandidate = numCells.find(
      (nc) => nc.c !== headerMap.colPrice && nc.c !== headerMap.colAmount,
    );
    quantity = qtyCandidate?.v;
  }

  if (quantity === undefined) return undefined;

  if (priceVal !== undefined) {
    return { quantity, unitPrice: priceVal };
  }
  if (amountVal !== undefined) {
    const unitPrice =
      quantity > 0 ? Math.round(amountVal / quantity) : amountVal;
    return { quantity, unitPrice };
  }
  return undefined;
}

interface AmbiguousTwoCellRevenueRow {
  def: RevenueDefinition;
  sortOrder: number;
  numCells: Array<{ c: number; v: number }>;
}

type TwoCellInterpretation = 'UNIT_PRICE' | 'TOTAL_AMOUNT';

function interpretTwoCellRevenueRow(
  quantity: number,
  secondValue: number,
  mode: TwoCellInterpretation,
): { unitPrice: number; totalContribution: number } {
  if (mode === 'TOTAL_AMOUNT' && quantity > 0) {
    return {
      unitPrice: Math.round(secondValue / quantity),
      totalContribution: secondValue,
    };
  }
  return {
    unitPrice: secondValue,
    totalContribution: quantity * secondValue,
  };
}

function resolveTwoCellRevenueFallback(
  numCells: Array<{ c: number; v: number }>,
  colPrice: number,
  colAmount: number,
): { quantity: number; unitPrice: number } {
  const quantity = numCells[0].v;
  const secondCell = numCells[1];
  // If the second number aligns with dynamic colAmount, or if quantity > 1 and secondCell is large
  // and positioned after colPrice, it represents Total Amount.
  if (
    secondCell.c === colAmount ||
    (quantity > 1 && secondCell.v > 1000000 && secondCell.c > colPrice)
  ) {
    return {
      quantity,
      unitPrice:
        quantity > 0 ? Math.round(secondCell.v / quantity) : secondCell.v,
    };
  }
  return { quantity, unitPrice: secondCell.v };
}

function resolveMultiCellRevenueFallback(
  numCells: Array<{ c: number; v: number }>,
  colPrice: number,
): { quantity: number; unitPrice: number } {
  const quantity = numCells[0].v;
  const totalCandidate = numCells[numCells.length - 1].v;
  const priceCandidate = numCells
    .slice(1, -1)
    .find((nc) => Math.abs(quantity * nc.v - totalCandidate) < 100);
  if (priceCandidate) {
    return { quantity, unitPrice: priceCandidate.v };
  }
  const priceColCell = numCells.find((nc) => nc.c === colPrice);
  return {
    quantity,
    unitPrice: priceColCell ? priceColCell.v : numCells[1].v,
  };
}

function selectTwoCellInterpretations(
  ambiguousRows: AmbiguousTwoCellRevenueRow[],
  knownRevenue: number,
  totalRevenue: number,
): TwoCellInterpretation[] | undefined {
  const evaluateUniform = (mode: TwoCellInterpretation): number => {
    const sum = ambiguousRows.reduce(
      (acc, row) =>
        acc +
        interpretTwoCellRevenueRow(row.numCells[0].v, row.numCells[1].v, mode)
          .totalContribution,
      knownRevenue,
    );
    return Math.abs(sum - totalRevenue);
  };

  const unitPriceDelta = evaluateUniform('UNIT_PRICE');
  const totalAmountDelta = evaluateUniform('TOTAL_AMOUNT');

  const unitPriceMatches = unitPriceDelta <= RECONCILIATION_MISMATCH_THRESHOLD;
  const totalAmountMatches =
    totalAmountDelta <= RECONCILIATION_MISMATCH_THRESHOLD;

  if (unitPriceMatches || totalAmountMatches) {
    const winner: TwoCellInterpretation =
      unitPriceMatches && totalAmountMatches
        ? unitPriceDelta <= totalAmountDelta
          ? 'UNIT_PRICE'
          : 'TOTAL_AMOUNT'
        : unitPriceMatches
          ? 'UNIT_PRICE'
          : 'TOTAL_AMOUNT';
    return ambiguousRows.map(() => winner);
  }

  if (ambiguousRows.length > 1 && ambiguousRows.length <= 10) {
    const totalCombos = 1 << ambiguousRows.length;
    let bestDelta = Infinity;
    let bestTotalAmountCount = Infinity;
    let bestModes: TwoCellInterpretation[] | undefined;

    for (let mask = 0; mask < totalCombos; mask++) {
      let sum = knownRevenue;
      let totalAmountCount = 0;
      const candidateModes: TwoCellInterpretation[] = [];

      for (let i = 0; i < ambiguousRows.length; i++) {
        const mode: TwoCellInterpretation =
          (mask & (1 << i)) !== 0 ? 'TOTAL_AMOUNT' : 'UNIT_PRICE';
        if (mode === 'TOTAL_AMOUNT') totalAmountCount++;
        candidateModes.push(mode);
        sum += interpretTwoCellRevenueRow(
          ambiguousRows[i].numCells[0].v,
          ambiguousRows[i].numCells[1].v,
          mode,
        ).totalContribution;
      }

      const delta = Math.abs(sum - totalRevenue);
      if (
        delta <= RECONCILIATION_MISMATCH_THRESHOLD &&
        (delta < bestDelta ||
          (delta === bestDelta && totalAmountCount < bestTotalAmountCount))
      ) {
        bestDelta = delta;
        bestTotalAmountCount = totalAmountCount;
        bestModes = candidateModes;
      }
    }

    return bestModes;
  }

  return undefined;
}

function disambiguateTwoCellRevenueRows(
  ambiguousRows: AmbiguousTwoCellRevenueRow[],
  knownRevenue: number,
  totalRevenue: number | undefined,
  colPrice: number,
  colAmount: number,
): ParsedCustomerBudgetRow['__revenueLines'] {
  if (ambiguousRows.length === 0) return [];

  const matchedModes =
    totalRevenue !== undefined
      ? selectTwoCellInterpretations(ambiguousRows, knownRevenue, totalRevenue)
      : undefined;

  return ambiguousRows.map((row, idx) => {
    const quantity = row.numCells[0].v;
    const secondValue = row.numCells[1].v;
    const resolved = matchedModes
      ? {
          quantity,
          unitPrice: interpretTwoCellRevenueRow(
            quantity,
            secondValue,
            matchedModes[idx],
          ).unitPrice,
        }
      : resolveTwoCellRevenueFallback(row.numCells, colPrice, colAmount);

    return {
      description: row.def.label,
      passengerTypeCode: row.def.code,
      quantity: resolved.quantity,
      unitCode: 'PAX',
      unitPrice: resolved.unitPrice,
      vatRate: 0,
      sortOrder: row.sortOrder,
    };
  });
}

export function findCustomerBudgetSheet(
  workbook: xlsx.WorkBook,
): string | undefined {
  // 1. Direct name match (case & diacritic tolerant)
  for (const name of workbook.SheetNames) {
    const s = slug(name);
    if (
      s.includes('DU-TOAN') ||
      s.includes('DU-TRU') ||
      s.includes('BUDGET') ||
      s.includes('CHI-PHI')
    ) {
      return name;
    }
  }

  // 2. Content-based scan across sheets: check for characteristic budget markers
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (sheet && checkSheetHasBudgetMarkers(sheet)) {
      return name;
    }
  }

  return undefined;
}

function checkSheetHasBudgetMarkers(sheet: xlsx.WorkSheet): boolean {
  if (!sheet) return false;
  let hasTitleMarker = false;
  let hasSTTMarker = false;

  const range = sheet['!ref']
    ? xlsx.utils.decode_range(sheet['!ref'])
    : { s: { r: 0, c: 0 }, e: { r: 50, c: 20 } };
  const maxRow = Math.min(range.e.r, 35);

  for (let r = 0; r <= maxRow; r++) {
    for (let c = 0; c <= Math.min(range.e.c, 15); c++) {
      const addr = xlsx.utils.encode_cell({ r, c });
      const cellVal = text(sheet[addr]?.v).toUpperCase();
      if (cellVal.includes('DỰ TRÙ') || cellVal.includes('DỰ TOÁN')) {
        hasTitleMarker = true;
      }
      if (cellVal === 'STT' || cellVal === 'STT.') {
        hasSTTMarker = true;
      }
      if (hasTitleMarker && hasSTTMarker) return true;
    }
  }
  return hasTitleMarker && hasSTTMarker;
}

export function looksLikeCustomerBudgetWorkbook(
  workbook: xlsx.WorkBook,
): boolean {
  for (const name of workbook.SheetNames) {
    const s = slug(name);
    if (
      s.includes('DU-TOAN') ||
      s.includes('DU-TRU') ||
      s.includes('BUDGET') ||
      s.includes('CHI-PHI')
    ) {
      return true;
    }
  }

  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const range = sheet['!ref']
      ? xlsx.utils.decode_range(sheet['!ref'])
      : { s: { r: 0, c: 0 }, e: { r: 50, c: 20 } };
    const maxRow = Math.min(range.e.r, 35);

    for (let r = 0; r <= maxRow; r++) {
      for (let c = 0; c <= Math.min(range.e.c, 15); c++) {
        const addr = xlsx.utils.encode_cell({ r, c });
        const cellVal = text(sheet[addr]?.v).toUpperCase();
        if (cellVal.includes('DỰ TRÙ') || cellVal.includes('DỰ TOÁN')) {
          return true;
        }
      }
    }
  }
  return false;
}

const CUSTOMER_NAME_LABELS = [
  'HỌ TÊN NGƯỜI LIÊN HỆ',
  'TÊN NGƯỜI LIÊN HỆ',
  'NGƯỜI LIÊN HỆ',
  'TÊN KHÁCH HÀNG',
  'KHÁCH HÀNG',
  'TÊN KH',
];

const CUSTOMER_CODE_LABELS = ['MA-KHACH-HANG', 'MA-KH'];

function normalizeCodeLabel(value: string): string {
  return slug(value.replace(/đ/gi, 'd'));
}

function isCustomerCodeLabel(value: string): boolean {
  return CUSTOMER_CODE_LABELS.includes(normalizeCodeLabel(value.split(/[:：]/, 1)[0]));
}

function extractCustomerCodeFromHeader(
  sheet: xlsx.WorkSheet,
  headerRow: number,
  maxCol: number,
): string {
  const readCode = (r: number, c: number): string => {
    if (r < 0 || r >= headerRow || c < 0 || c > maxCol) return '';
    const cell = sheet[xlsx.utils.encode_cell({ r, c })];
    if (!cell || cell.v == null || cell.v instanceof Date || cell.t === 'e') return '';
    const value = text(cell.w ?? cell.v);
    const label = normalizeCodeLabel(value);
    if (!value || CUSTOMER_CODE_LABELS.includes(label) ||
      label === 'MA-HO-SO' || label === 'MA-HS' ||
      isHeaderMetadataLabel(value)) return '';
    return value;
  };

  for (let r = 0; r < headerRow; r++) {
    for (let c = 0; c <= maxCol; c++) {
      const raw = text(sheet[xlsx.utils.encode_cell({ r, c })]?.v);
      if (!raw) continue;
      const colon = raw.search(/[:：]/);
      const label = normalizeCodeLabel(colon < 0 ? raw : raw.slice(0, colon));
      if (!CUSTOMER_CODE_LABELS.includes(label)) continue;
      if (colon >= 0) {
        const inline = raw.slice(colon + 1).trim();
        if (inline) return inline;
      }
      const merged = (sheet['!merges'] || []).find(
        (range) => r >= range.s.r && r <= range.e.r && c >= range.s.c && c <= range.e.c,
      );
      const right = merged?.e.c ?? c;
      for (let next = right + 1; next <= Math.min(right + 4, maxCol); next++) {
        const cell = sheet[xlsx.utils.encode_cell({ r, c: next })];
        if (cell?.v == null || text(cell.v) === '') continue;
        const value = readCode(r, next);
        if (value) return value;
        break;
      }
      const below = (merged?.e.r ?? r) + 1;
      const value = readCode(below, c);
      if (value) return value;
    }
  }
  return '';
}

const PHONE_LABELS = [
  'SỐ ĐIỆN THOẠI',
  'ĐIỆN THOẠI',
  'SỐ ĐT',
  'SĐT',
  'MOBILE',
  'PHONE',
  'TEL',
  'HOTLINE',
];

const EMAIL_LABELS = ['ĐỊA CHỈ EMAIL', 'E-MAIL', 'EMAIL'];

const FINANCIAL_OR_SUMMARY_ROW_KEYWORDS = [
  'TỔNG DOANH THU',
  'DOANH THU',
  'TỔNG LỢI NHUẬN',
  'LỢI NHUẬN',
  'TỔNG CHI PHÍ',
  'CHI PHÍ',
  'ĐƠN GIÁ',
  'SỐ LƯỢNG',
  'THÀNH TIỀN',
  'NGƯỜI LỚN',
  'TRẺ EM',
  'GIÁ BÁN',
  'TỔNG CỘNG',
  'TỈ LỆ',
  'TỶ LỆ',
];

function escapeRegexLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripLabelDecorator(value: string): string {
  return value.replace(/[:：]+$/, '').trim().toUpperCase();
}

function matchesLabelList(upperVal: string, labels: readonly string[]): boolean {
  const cleaned = stripLabelDecorator(upperVal);
  return labels.some((label) => {
    if (
      cleaned === label ||
      upperVal.startsWith(`${label}:`) ||
      upperVal.startsWith(`${label}：`)
    ) {
      return true;
    }
    const boundaryPattern = new RegExp(
      `(?:^|[\\s(|/:：-])${escapeRegexLiteral(label)}(?:$|[\\s)|/:：-])`,
    );
    return boundaryPattern.test(cleaned);
  });
}

function isHeaderMetadataLabel(value: string): boolean {
  const upperVal = value.trim().toUpperCase();
  if (!upperVal) return false;
  if (
    matchesLabelList(upperVal, CUSTOMER_NAME_LABELS) ||
    matchesLabelList(upperVal, PHONE_LABELS) ||
    matchesLabelList(upperVal, EMAIL_LABELS) ||
    isBirthDateLabel(value)
  ) {
    return true;
  }
  const cleaned = stripLabelDecorator(upperVal);
  return (
    cleaned === 'MẢNG' ||
    cleaned === 'LOẠI HÌNH' ||
    cleaned.includes('TUYẾN') ||
    cleaned.includes('HÀNH TRÌNH') ||
    cleaned.includes('SỐ NGÀY') ||
    cleaned.includes('THỜI GIAN') ||
    cleaned.includes('NGÀY BẮT ĐẦU') ||
    cleaned.includes('NGÀY KẾT THÚC') ||
    cleaned.includes('DỰ TRÙ') ||
    cleaned.includes('DỰ TOÁN')
  );
}

function extractInlineAfterColon(
  rawStr: string,
  labels: readonly string[],
): string {
  const colonIdx = rawStr.search(/[:：]/);
  if (colonIdx === -1) return '';
  const left = rawStr.slice(0, colonIdx).trim().toUpperCase();
  if (!matchesLabelList(left, labels)) return '';
  return rawStr.slice(colonIdx + 1).trim();
}

function isFinancialOrSummaryHeaderRow(rowUpperText: string): boolean {
  return FINANCIAL_OR_SUMMARY_ROW_KEYWORDS.some((kw) =>
    rowUpperText.includes(kw),
  );
}

function readRowUpperText(
  sheet: xlsx.WorkSheet,
  r: number,
  maxCol: number,
): string {
  let rowUpperText = '';
  for (let c = 0; c <= maxCol; c++) {
    const val = text(sheet[xlsx.utils.encode_cell({ r, c })]?.v);
    if (val) rowUpperText += ' ' + val.toUpperCase();
  }
  return rowUpperText;
}

function pickAdjacentHeaderRawValue(
  sheet: xlsx.WorkSheet,
  r: number,
  c: number,
  maxCol: number,
  maxRow: number,
  options: { allowVerticalFallback?: boolean } = {},
): unknown {
  if (c + 1 <= maxCol) {
    const raw1 = sheet[xlsx.utils.encode_cell({ r, c: c + 1 })]?.v;
    const str1 = text(raw1);
    if (str1) {
      return isHeaderMetadataLabel(str1) ? undefined : raw1;
    }
  }
  if (c + 2 <= maxCol) {
    const raw2 = sheet[xlsx.utils.encode_cell({ r, c: c + 2 })]?.v;
    const str2 = text(raw2);
    if (str2 && !isHeaderMetadataLabel(str2)) {
      return raw2;
    }
  }
  if (options.allowVerticalFallback && r + 1 < maxRow) {
    const nextRowText = readRowUpperText(sheet, r + 1, maxCol);
    if (!isFinancialOrSummaryHeaderRow(nextRowText)) {
      const belowRaw = sheet[xlsx.utils.encode_cell({ r: r + 1, c })]?.v;
      const belowStr = text(belowRaw);
      if (
        belowStr &&
        !(belowRaw instanceof Date) &&
        !isHeaderMetadataLabel(belowStr)
      ) {
        return belowRaw;
      }
    }
  }
  return undefined;
}

function extractLabeledFieldValue(params: {
  sheet: xlsx.WorkSheet;
  r: number;
  c: number;
  maxCol: number;
  maxRow: number;
  strVal: string;
  labels: readonly string[];
  extractor: (raw: unknown) => string;
}): string {
  const inlineVal = extractInlineAfterColon(params.strVal, params.labels);
  if (inlineVal) {
    return params.extractor(inlineVal);
  }
  const horizontalRaw = pickAdjacentHeaderRawValue(
    params.sheet,
    params.r,
    params.c,
    params.maxCol,
    params.maxRow,
  );
  if (horizontalRaw !== undefined) {
    const extracted = params.extractor(horizontalRaw);
    if (extracted) return extracted;
  }
  // Vertical stacked header fallback (e.g., stacked SĐT / Email / Khách hàng box)
  const verticalRaw = pickAdjacentHeaderRawValue(
    params.sheet,
    params.r,
    params.c,
    params.maxCol,
    params.maxRow,
    { allowVerticalFallback: true },
  );
  return verticalRaw !== undefined ? params.extractor(verticalRaw) : '';
}

function extractCustomerHeaderContacts(
  sheet: xlsx.WorkSheet,
  costHeaderRow: number,
  maxCol: number,
): { customerName: string; phone: string; email: string } {
  let customerName = '';
  let phone = '';
  let email = '';
  let hasExplicitNameLabel = false;
  let hasExplicitPhoneLabel = false;
  let hasExplicitEmailLabel = false;

  const extractCleanName = (raw: unknown): string => {
    if (raw instanceof Date || typeof raw === 'number') return '';
    const candidate = text(raw);
    if (!candidate || candidate.includes('|') || isHeaderMetadataLabel(candidate)) {
      return '';
    }
    return candidate;
  };
  const extractLabeledPhone = (raw: unknown): string =>
    extractPhoneFromExcelCell(raw, { allowNumericNineDigit: true });

  // Pass 1: Explicit labeled proximity scan (ignores company banner lines with '|')
  for (let r = 0; r < costHeaderRow; r++) {
    for (let c = 0; c <= maxCol; c++) {
      const addr = xlsx.utils.encode_cell({ r, c });
      const strVal = text(sheet[addr]?.v);
      if (!strVal || strVal.includes('|')) continue;
      const upperVal = strVal.toUpperCase();

      if (!isCustomerCodeLabel(strVal) && matchesLabelList(upperVal, CUSTOMER_NAME_LABELS)) {
        hasExplicitNameLabel = true;
        if (!customerName) {
          customerName = extractLabeledFieldValue({
            sheet,
            r,
            c,
            maxCol,
            maxRow: costHeaderRow,
            strVal,
            labels: CUSTOMER_NAME_LABELS,
            extractor: extractCleanName,
          });
        }
      }

      if (matchesLabelList(upperVal, PHONE_LABELS)) {
        hasExplicitPhoneLabel = true;
        if (!phone) {
          phone = extractLabeledFieldValue({
            sheet,
            r,
            c,
            maxCol,
            maxRow: costHeaderRow,
            strVal,
            labels: PHONE_LABELS,
            extractor: extractLabeledPhone,
          });
        }
      }

      if (matchesLabelList(upperVal, EMAIL_LABELS)) {
        hasExplicitEmailLabel = true;
        if (!email) {
          email = extractLabeledFieldValue({
            sheet,
            r,
            c,
            maxCol,
            maxRow: costHeaderRow,
            strVal,
            labels: EMAIL_LABELS,
            extractor: extractEmailFromExcelCell,
          });
        }
      }
    }
  }

  // Pass 2: Guarded unlabeled scan (explicitly skips financial/summary rows
  // and rejects bare numeric integers so revenue sums like 145,800,000 never leak as phones)
  if ((!phone && !hasExplicitPhoneLabel) || (!email && !hasExplicitEmailLabel)) {
    for (let r = 0; r < costHeaderRow; r++) {
      const rowUpperText = readRowUpperText(sheet, r, maxCol);
      if (isFinancialOrSummaryHeaderRow(rowUpperText)) {
        continue;
      }

      for (let c = 0; c <= maxCol; c++) {
        const rawVal = sheet[xlsx.utils.encode_cell({ r, c })]?.v;
        if (!phone && !hasExplicitPhoneLabel) {
          const detectedPhone = extractPhoneFromExcelCell(rawVal, {
            allowNumericNineDigit: false,
          });
          if (detectedPhone) phone = detectedPhone;
        }
        if (!email && !hasExplicitEmailLabel) {
          const detectedEmail = extractEmailFromExcelCell(rawVal);
          if (detectedEmail) email = detectedEmail;
        }
      }
    }
  }

  // Pass 3: Legacy fixed-cell fallback only when no explicit label claimed the field
  if (!customerName && !hasExplicitNameLabel) {
    customerName = extractCleanName(sheet['C10']?.v);
  }
  if (!phone && !hasExplicitPhoneLabel) {
    phone = extractPhoneFromExcelCell(sheet['E10']?.v, {
      allowNumericNineDigit: true,
    });
  }
  if (!email && !hasExplicitEmailLabel) {
    email = extractEmailFromExcelCell(sheet['G10']?.v);
  }

  return { customerName, phone, email };
}

export function isCustomerBudgetWorkbook(workbook: xlsx.WorkBook): boolean {
  const sheetName = findCustomerBudgetSheet(workbook);
  if (!sheetName) return false;
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return false;
  return checkSheetHasBudgetMarkers(sheet);
}

export function computeFinancialReconciliation(
  revenueLines: Array<{ quantity?: number; unitPrice?: number }> = [],
  costLines: Array<{
    quantity: number;
    multiplier: number;
    unitPrice: number;
    vatRate?: number;
    sourceAmount?: number;
    calculatedAmount?: number;
    isTamperedFormula?: boolean;
    description?: string;
  }> = [],
  sourceSummary?: {
    totalRevenue?: number;
    totalCost?: number;
    totalProfit?: number;
  },
  rates: FinancialTaxRates = DEFAULT_FINANCIAL_TAX_RATES,
): FinancialReconciliation {
  const lineTamperingWarnings: string[] = [];

  const normalizedCostLines: ValuationLineInput[] = costLines.map(
    (line, idx) => {
      const lineCalculated = calculateWorkbookGrossAmount(line);
      const sourceDelta =
        line.sourceAmount !== undefined
          ? Math.abs(line.sourceAmount - lineCalculated)
          : 0;
      const hasAmountTampering =
        sourceDelta > RECONCILIATION_MISMATCH_THRESHOLD;

      if (hasAmountTampering && line.sourceAmount !== undefined) {
        lineTamperingWarnings.push(
          `Dòng chi phí "${line.description || `#${idx + 1}`}" có công thức lệch: Excel ghi ${formatVnd(line.sourceAmount)}, tính độc lập (SL × HS × Đơn giá) là ${formatVnd(lineCalculated)} (lệch ${formatVnd(sourceDelta)}).`,
        );
      }

      return {
        quantity: line.quantity,
        multiplier: line.multiplier,
        unitPrice: line.unitPrice,
        vatRate: line.vatRate,
        isTamperedFormula:
          Boolean(line.isTamperedFormula) || hasAmountTampering,
      };
    },
  );

  const valuationResult = reconcileEstimateValuation(
    revenueLines,
    normalizedCostLines,
    sourceSummary,
    rates,
  );
  const calculatedRevenue = valuationResult.valuation.revenueGross;
  const calculatedCost = valuationResult.valuation.costGross;
  const calculatedGrossProfit = valuationResult.calculatedProfit;
  const calculatedProfitMarginPercent = valuationResult.calculatedMargin;

  const warnings: string[] = [];
  if (
    sourceSummary?.totalRevenue !== undefined &&
    valuationResult.revenueDelta > RECONCILIATION_MISMATCH_THRESHOLD
  ) {
    warnings.push(
      `Chênh lệch doanh thu: Từng dòng tính ra ${formatVnd(calculatedRevenue)}, file Excel ghi ${formatVnd(sourceSummary.totalRevenue)} (lệch ${formatVnd(valuationResult.revenueDelta)})`,
    );
  }

  if (
    sourceSummary?.totalCost !== undefined &&
    valuationResult.costDelta > RECONCILIATION_MISMATCH_THRESHOLD
  ) {
    warnings.push(
      `Chênh lệch chi phí: Từng dòng tính ra ${formatVnd(calculatedCost)}, file Excel ghi ${formatVnd(sourceSummary.totalCost)} (lệch ${formatVnd(valuationResult.costDelta)})`,
    );
  }

  warnings.push(...lineTamperingWarnings);

  if (
    sourceSummary?.totalProfit !== undefined &&
    valuationResult.profitDelta > RECONCILIATION_MISMATCH_THRESHOLD
  ) {
    warnings.push(
      `Chênh lệch lợi nhuận: Hệ thống tính ra ${formatVnd(calculatedGrossProfit)}, file Excel ghi ${formatVnd(Number(sourceSummary.totalProfit))} (lệch ${formatVnd(valuationResult.profitDelta)})`,
    );
  }

  return {
    calculatedRevenue,
    calculatedCost,
    calculatedGrossProfit,
    calculatedProfitMarginPercent,
    revenueDelta: valuationResult.revenueDelta,
    costDelta: valuationResult.costDelta,
    profitDelta: valuationResult.profitDelta,
    status: valuationResult.status,
    warnings,
  };
}

export function parseCustomerBudgetWorkbook(
  workbook: xlsx.WorkBook,
  options?: CustomerBudgetParseOptions,
): ParsedCustomerBudgetRow {
  const sheetName = findCustomerBudgetSheet(workbook);
  if (!sheetName) throw new Error('Không tìm thấy sheet Dự toán phù hợp');
  const sheet = workbook.Sheets[sheetName];
  const cell = (address: string): unknown => sheet[address]?.v;

  const range = sheet['!ref']
    ? xlsx.utils.decode_range(sheet['!ref'])
    : { s: { r: 0, c: 0 }, e: { r: 100, c: 20 } };

  // 1. Locate costHeaderRow dynamically by scanning for STT and a description/service column
  let costHeaderRow = -1;
  let colSTT = 0; // A
  let colDesc = 1; // B
  let colSupplier = 2; // C
  let colSupplierIsExplicit = false;
  let colQty = 3; // D
  let colMultiplier = 4; // E
  let colPrice = 5; // F
  let colAmount = 6; // G
  let colProgress = 7; // H
  let colVat: number | undefined;

  let bestRow = -1;
  let bestScore = 0;
  let bestSttCol = 0;

  for (let r = 0; r <= Math.min(range.e.r, 35); r++) {
    let score = 0;
    let candidateSttCol = -1;

    for (let c = 0; c <= Math.min(range.e.c, 15); c++) {
      const addr = xlsx.utils.encode_cell({ r, c });
      const val = text(sheet[addr]?.v).toUpperCase();
      if (val === 'STT' || val === 'STT.' || val === 'NO' || val === 'NO.') {
        score += 2;
        candidateSttCol = c;
      }
      if (
        val.includes('NỘI DUNG') ||
        val.includes('DIỄN GIẢI') ||
        val.includes('DỊCH VỤ') ||
        val.includes('CHI PHÍ')
      ) {
        score += 2;
      }
      if (val.includes('ĐƠN GIÁ') || val === 'GIÁ') {
        score += 1;
      }
      if (
        val.includes('THÀNH TIỀN') ||
        val.includes('GIÁ TIỀN') ||
        val.includes('SỐ TIỀN')
      ) {
        score += 1;
      }
      if (val === 'SL' || val.includes('SỐ LƯỢNG')) {
        score += 1;
      }
      if (val === 'ĐVT' || val.includes('HỆ SỐ') || val.includes('SỐ NGÀY')) {
        score += 1;
      }
    }

    if (score > bestScore && candidateSttCol !== -1) {
      bestScore = score;
      bestRow = r;
      bestSttCol = candidateSttCol;
    }
  }

  if (bestRow !== -1 && bestScore >= 3) {
    costHeaderRow = bestRow;
    colSTT = bestSttCol;
    // Inspect columns in this header row to map columns dynamically
    for (let c = 0; c <= Math.min(range.e.c, 15); c++) {
      const addr = xlsx.utils.encode_cell({ r: bestRow, c });
      const val = text(sheet[addr]?.v).toUpperCase();
      if (val.includes('NỘI DUNG') || val.includes('DỊCH VỤ')) {
        colDesc = c;
      } else if (val.includes('NHÀ CUNG CẤP') || val.includes('NCC')) {
        colSupplier = c;
        colSupplierIsExplicit = true;
      } else if (val.includes('DIỄN GIẢI')) {
        colSupplier = c;
      } else if (val === 'SL' || val.includes('SỐ LƯỢNG')) colQty = c;
      else if (
        val === 'ĐVT' ||
        val.includes('HỆ SỐ') ||
        val.includes('SỐ NGÀY')
      )
        colMultiplier = c;
      else if (val.includes('ĐƠN GIÁ')) colPrice = c;
      else if (
        val.includes('GIÁ TIỀN') ||
        val.includes('THÀNH TIỀN') ||
        val.includes('SỐ TIỀN')
      )
        colAmount = c;
      else if (val.includes('TIẾN ĐỘ') || val.includes('TRẠNG THÁI'))
        colProgress = c;
      else if (
        val === 'VAT' ||
        val === '% VAT' ||
        val.includes('THUẾ') ||
        val.includes('VAT (%)')
      )
        colVat = c;
    }
  }

  // Fallback: If no row had both STT and description, check if any row had STT alone
  if (costHeaderRow === -1) {
    for (let r = 0; r <= Math.min(range.e.r, 35); r++) {
      for (let c = 0; c <= Math.min(range.e.c, 15); c++) {
        const addr = xlsx.utils.encode_cell({ r, c });
        const val = text(sheet[addr]?.v).toUpperCase();
        if (val === 'STT' || val === 'STT.') {
          costHeaderRow = r;
          colSTT = c;
          break;
        }
      }
      if (costHeaderRow !== -1) break;
    }
  }

  // If still not found, throw clear diagnostic error!
  if (costHeaderRow === -1) {
    throw new Error(
      'Đã nhận diện file Dự toán tour nhưng không tìm thấy dòng tiêu đề [STT, NỘI DUNG/DIỄN GIẢI...] trong 35 dòng đầu tiên. Vui lòng kiểm tra lại cấu trúc bảng chi phí.',
    );
  }

  // 2. Dynamic Metadata Scan in rows 0 to costHeaderRow
  const headerMaxCol = Math.min(range.e.c, 15);
  const { customerName, phone, email } = extractCustomerHeaderContacts(
    sheet,
    costHeaderRow,
    headerMaxCol,
  );
  const customerCode = extractCustomerCodeFromHeader(
    sheet,
    costHeaderRow,
    Math.min(range.e.c, 100),
  );
  let title = '';
  let dob = '';
  let route = '';
  let startDate = '';
  let endDate = '';
  let tourDuration = '';
  let businessLineName = '';
  let marketTypeName = '';

  for (let r = 0; r < costHeaderRow; r++) {
    for (let c = 0; c <= headerMaxCol; c++) {
      const addr = xlsx.utils.encode_cell({ r, c });
      const rawVal = sheet[addr]?.v;
      const strVal = text(rawVal);
      const upperVal = strVal.toUpperCase();

      // Title detection
      if (upperVal.includes('DỰ TRÙ') || upperVal.includes('DỰ TOÁN')) {
        const nextCell =
          text(sheet[xlsx.utils.encode_cell({ r, c: c + 3 })]?.v) ||
          text(sheet[xlsx.utils.encode_cell({ r, c: c + 1 })]?.v);
        if (nextCell && !title) {
          title = nextCell;
        } else if (!title) {
          title = strVal;
        }
      }

      // Date of birth: only from explicit birth-date labels to avoid hijacking schedule Date cells
      if (isBirthDateLabel(strVal) && !dob) {
        const inlineDob = normalizeCalendarDate(
          strVal.replace(/^[^:：]+[:：]\s*/, ''),
        );
        const adjacentDob =
          normalizeCalendarDate(sheet[xlsx.utils.encode_cell({ r, c: c + 1 })]?.v) ||
          normalizeCalendarDate(sheet[xlsx.utils.encode_cell({ r, c: c + 2 })]?.v);
        dob = inlineDob || adjacentDob || '';
      }

      // Route
      if (
        (upperVal.includes('TUYẾN') || upperVal.includes('HÀNH TRÌNH')) &&
        !route
      ) {
        route =
          text(sheet[xlsx.utils.encode_cell({ r, c: c + 1 })]?.v) ||
          text(sheet[xlsx.utils.encode_cell({ r, c: c + 2 })]?.v);
      }

      // Tour duration
      if (
        (upperVal.includes('SỐ NGÀY') || upperVal.includes('THỜI GIAN')) &&
        !tourDuration
      ) {
        const nextVal = text(
          sheet[xlsx.utils.encode_cell({ r, c: c + 1 })]?.v,
        );
        if (nextVal.toLowerCase().includes('ngày')) {
          tourDuration = nextVal;
        }
      } else if (
        strVal.toLowerCase().includes('ngày') &&
        !tourDuration &&
        (strVal.includes('đêm') || /\d+\s*ngày/i.test(strVal))
      ) {
        tourDuration = strVal;
      }

      // Business line
      if (upperVal === 'MẢNG' && !businessLineName) {
        businessLineName = text(
          sheet[xlsx.utils.encode_cell({ r, c: c + 1 })]?.v,
        );
      }

      // Market type
      if (upperVal === 'LOẠI HÌNH' && !marketTypeName) {
        marketTypeName = text(
          sheet[xlsx.utils.encode_cell({ r, c: c + 1 })]?.v,
        );
      }
    }
  }

  // Fallback to legacy fixed positions if not detected by scanner
  title = title || text(cell('D9')) || text(cell('A9')) || 'Dự toán tour';
  route = route || text(cell('C11'));
  tourDuration = tourDuration || text(cell('H11'));

  const scheduleExtraction = extractScheduleDatesFromWorkbookSheet(sheet, {
    costHeaderRow,
    maxCol: Math.min(range.e.c, 15),
    tourDuration,
    fallbackRangeCell: 'F11',
  });
  startDate = scheduleExtraction.startDate || '';
  endDate = scheduleExtraction.endDate || '';

  if (!dob && !(scheduleExtraction.consumedCells || []).includes('I10')) {
    dob = normalizeCalendarDate(cell('I10')) || '';
  }

  businessLineName = businessLineName || text(cell('H13')) || 'TOUR';
  // A missing classification must remain visible to staging validation.

  const startCode = formatDateCode(startDate);
  const code = `${startCode}-${slug(title).slice(0, 30)}`.slice(0, 50);

  // 3. Scan Revenue Lines (Adult, Child 70%, Child 50%, Child free)
  const revenueLines: ParsedCustomerBudgetRow['__revenueLines'] = [];
  const ambiguousTwoCellRows: AmbiguousTwoCellRevenueRow[] = [];
  const revenueMaxCol = Math.min(range.e.c, 25);
  const revenueHeader = detectRevenueHeaderColumns(
    sheet,
    costHeaderRow,
    revenueMaxCol,
  );

  let totalRevenue: number | undefined;
  let totalProfit: number | undefined;
  let profitRate: number | undefined;

  for (let r = 0; r < costHeaderRow; r++) {
    let rowText = '';
    const numCells: Array<{ c: number; v: number }> = [];

    for (let c = 0; c <= revenueMaxCol; c++) {
      const addr = xlsx.utils.encode_cell({ r, c });
      const raw = sheet[addr]?.v;
      const str = text(raw).toUpperCase();
      rowText += ' ' + str;
      const num = number(raw);
      if (num !== undefined) {
        numCells.push({ c, v: num });
      }
    }

    // Check summary rows
    if (rowText.includes('TỔNG DOANH THU') && totalRevenue === undefined) {
      if (numCells.length > 0) totalRevenue = numCells[0].v;
    }
    if (rowText.includes('TỔNG LỢI NHUẬN') && totalProfit === undefined) {
      if (numCells.length >= 1) totalProfit = numCells[0].v;
      if (numCells.length >= 2) profitRate = numCells[1].v;
    }

    if (revenueHeader && r === revenueHeader.headerRow) {
      continue;
    }

    // Check revenue lines
    for (const [index, def] of REVENUE_DEFINITIONS.entries()) {
      const isMatch = def.pattern
        ? def.pattern.test(rowText)
        : def.keywords.some((kw) => rowText.includes(kw));
      if (!isMatch) continue;
      if (
        revenueLines.some((rl) => rl.description === def.label) ||
        ambiguousTwoCellRows.some((ar) => ar.def.label === def.label)
      ) {
        continue;
      }

      if (revenueHeader && r > revenueHeader.headerRow) {
        const resolved = resolveRevenueLineFromHeader(numCells, revenueHeader);
        if (resolved) {
          revenueLines.push(buildRevenueLine(def, index, resolved));
          continue;
        }
      }

      if (numCells.length >= 3) {
        const resolved = resolveMultiCellRevenueFallback(numCells, colPrice);
        revenueLines.push(buildRevenueLine(def, index, resolved));
      } else if (numCells.length === 2) {
        ambiguousTwoCellRows.push({
          def,
          sortOrder: index,
          numCells,
        });
      }
    }
  }

  if (ambiguousTwoCellRows.length > 0) {
    const knownRevenue = revenueLines.reduce(
      (sum, line) => sum + line.quantity * line.unitPrice,
      0,
    );
    revenueLines.push(
      ...disambiguateTwoCellRevenueRows(
        ambiguousTwoCellRows,
        knownRevenue,
        totalRevenue,
        colPrice,
        colAmount,
      ),
    );
    revenueLines.sort((a, b) => a.sortOrder - b.sortOrder);
  }

  // Fallback to legacy fixed cells if revenueLines wasn't found by dynamic label scan
  if (revenueLines.length === 0) {
    const legacyDefs = [
      ['Người lớn', 'ADULT', 'C12', 'F12'],
      ['Trẻ em 70%', 'CHILD', 'C13', 'F13'],
      ['Trẻ em 50%', 'CHILD', 'C14', 'F14'],
      ['Trẻ em miễn phí', 'CHILD', 'C15', 'F15'],
    ] as const;
    legacyDefs.forEach(
      ([description, passengerTypeCode, quantityCell, priceCell], index) => {
        const quantity = number(cell(quantityCell));
        const unitPrice = number(cell(priceCell));
        if (quantity !== undefined && unitPrice !== undefined) {
          revenueLines.push({
            description,
            passengerTypeCode,
            quantity,
            unitCode: 'PAX',
            unitPrice,
            vatRate: 0,
            sortOrder: index,
          });
        }
      },
    );
  }

  // 4. Dynamic Cost Lines Parsing & Dynamic Table Boundary
  const costLines: CustomerBudgetLine[] = [];
  let section: 'I' | 'II' = 'I';
  let sectionIVatRate = options?.defaultSectionIVatRate
    ?? options?.financialTaxRates?.costVatPercent
    ?? DEFAULT_FINANCIAL_TAX_RATES.costVatPercent;
  let categoryName = '';
  let totalCost: number | undefined;
  let consecutiveEmptyRows = 0;

  // Pre-scan to locate explicit summary row if present in the sheet
  let summaryRowIndex = -1;
  for (let r = costHeaderRow + 1; r <= range.e.r + 5; r++) {
    const p = text(sheet[xlsx.utils.encode_cell({ r, c: colSTT })]?.v).toUpperCase();
    const d = text(sheet[xlsx.utils.encode_cell({ r, c: colDesc })]?.v).toUpperCase();
    if (
      p === 'TỔNG CỘNG' ||
      d === 'TỔNG CỘNG' ||
      p.includes('TỔNG CHI PHÍ') ||
      d.includes('TỔNG CHI PHÍ')
    ) {
      summaryRowIndex = r;
      break;
    }
  }

  for (let r = costHeaderRow + 1; r <= range.e.r + 5; r++) {
    const prefix = text(
      sheet[xlsx.utils.encode_cell({ r, c: colSTT })]?.v,
    );
    const description = text(
      sheet[xlsx.utils.encode_cell({ r, c: colDesc })]?.v,
    );
    const rawSupplierName = text(
      sheet[xlsx.utils.encode_cell({ r, c: colSupplier })]?.v,
    );
    const quantity = number(
      sheet[xlsx.utils.encode_cell({ r, c: colQty })]?.v,
    );
    const multiplier = number(
      sheet[xlsx.utils.encode_cell({ r, c: colMultiplier })]?.v,
    );
    const unitPrice = number(
      sheet[xlsx.utils.encode_cell({ r, c: colPrice })]?.v,
    );
    const sourceAmount = number(
      sheet[xlsx.utils.encode_cell({ r, c: colAmount })]?.v,
    );
    const progress = text(
      sheet[xlsx.utils.encode_cell({ r, c: colProgress })]?.v,
    );

    // Check if row has any meaningful content
    const hasRowContent =
      prefix !== '' ||
      description !== '' ||
      rawSupplierName !== '' ||
      quantity !== undefined ||
      multiplier !== undefined ||
      unitPrice !== undefined ||
      sourceAmount !== undefined;

    if (!hasRowContent) {
      consecutiveEmptyRows++;
      // If there is an explicit summary row ahead, do not prematurely break on template padding
      if (summaryRowIndex !== -1 && r < summaryRowIndex) {
        continue;
      }
      // If no summary row exists ahead, check if Section II is positioned ahead within 25 rows
      if (section === 'I') {
        let hasSectionIIAhead = false;
        for (
          let nextR = r + 1;
          nextR <= Math.min(range.e.r + 5, r + 25);
          nextR++
        ) {
          const np = text(
            sheet[xlsx.utils.encode_cell({ r: nextR, c: colSTT })]?.v,
          ).toUpperCase();
          const nd = text(
            sheet[xlsx.utils.encode_cell({ r: nextR, c: colDesc })]?.v,
          ).toUpperCase();
          if (
            np === 'II' ||
            /KHÔNG\s*(?:CÓ\s*)?VAT/i.test(nd + ' ' + np) ||
            /CHƯA\s*(?:CÓ\s*)?VAT/i.test(nd + ' ' + np)
          ) {
            hasSectionIIAhead = true;
            break;
          }
        }
        if (hasSectionIIAhead) {
          continue;
        }
      }
      if (consecutiveEmptyRows >= 3) {
        break;
      }
      continue;
    }
    consecutiveEmptyRows = 0;

    const upperPrefix = prefix.toUpperCase();
    const upperDesc = description.toUpperCase();

    // Check for summary / End of table
    if (
      upperPrefix === 'TỔNG CỘNG' ||
      upperDesc === 'TỔNG CỘNG' ||
      upperPrefix.includes('TỔNG CHI PHÍ')
    ) {
      totalCost =
        sourceAmount ??
        number(sheet[xlsx.utils.encode_cell({ r, c: 6 })]?.v) ??
        number(sheet[xlsx.utils.encode_cell({ r, c: colAmount })]?.v) ??
        totalCost;
      break;
    }

    // Check Section II first (to avoid 'KHÔNG CÓ VAT' matching 'CÓ VAT')
    if (
      prefix === 'II' ||
      upperPrefix === 'II' ||
      /KHÔNG\s*(?:CÓ\s*)?VAT/i.test(upperDesc + ' ' + upperPrefix) ||
      /CHƯA\s*(?:CÓ\s*)?VAT/i.test(upperDesc + ' ' + upperPrefix)
    ) {
      section = 'II';
      categoryName = '';
      continue;
    }

    if (
      prefix === 'I' ||
      upperPrefix === 'I' ||
      (!/KHÔNG|CHƯA/i.test(upperDesc) && upperDesc.includes('CÓ VAT'))
    ) {
      section = 'I';
      categoryName = '';
      const vatMatch = (description + ' ' + prefix).match(
        /VAT\s*\(?(\d+(?:\.\d+)?)%\)?/i,
      );
      if (vatMatch) {
        sectionIVatRate = Number(vatMatch[1]);
      }
      continue;
    }

    if (isCategoryMarker(prefix) && description) {
      categoryName = description;
      continue;
    }

    if (
      upperPrefix === 'TỔNG CỘNG' ||
      upperDesc === 'TỔNG CỘNG' ||
      upperDesc === 'NỘI DUNG'
    )
      continue;
    if (unitPrice === undefined && sourceAmount === undefined) continue;

    const safeQuantity = quantity ?? 1;
    const safeMultiplier = multiplier ?? 1;
    const safeUnitPrice =
      unitPrice ??
      (safeQuantity > 0 && safeMultiplier > 0
        ? (sourceAmount ?? 0) / safeQuantity / safeMultiplier
        : 0);
    const calculatedAmount = safeQuantity * safeMultiplier * safeUnitPrice;
    const amount = sourceAmount ?? calculatedAmount;

    // Skip unnamed, supplier-less, zero-value template placeholder rows while
    // retaining named 0 đ complimentary lines and unnamed nonzero anomalies.
    const hasNamedIdentity = Boolean(description || rawSupplierName);
    const hasNonZeroFinancialValue =
      Math.abs(amount) > 0 ||
      Math.abs(calculatedAmount) > 0 ||
      Math.abs(safeUnitPrice) > 0;
    if (!hasNamedIdentity && !hasNonZeroFinancialValue) {
      continue;
    }

    const isTamperedFormula =
      sourceAmount !== undefined &&
      Math.abs(sourceAmount - calculatedAmount) >
        RECONCILIATION_MISMATCH_THRESHOLD;

    // Determine line VAT rate
    let lineVatRate = section === 'I' ? sectionIVatRate : 0;
    if (colVat !== undefined) {
      const inlineVatRaw = number(
        sheet[xlsx.utils.encode_cell({ r, c: colVat })]?.v,
      );
      if (inlineVatRaw !== undefined) {
        lineVatRate =
          inlineVatRaw <= 1 && inlineVatRaw > 0
            ? inlineVatRaw * 100
            : inlineVatRaw;
      }
    }

    const isSupplier =
      section === 'I'
        ? Boolean(rawSupplierName)
        : colSupplierIsExplicit && Boolean(rawSupplierName);
    const supplierName = isSupplier ? rawSupplierName : '';
    const lineNote =
      !isSupplier && rawSupplierName ? rawSupplierName : undefined;
    const noteParts = [
      lineNote,
      supplierName && `Nhà cung cấp: ${supplierName}`,
      progress && `Tiến độ: ${progress}`,
    ].filter(Boolean);

    const effectiveCategoryName =
      categoryName ||
      (section === 'I' ? 'I. CHI PHÍ CÓ VAT' : 'II. CHI PHÍ KHÔNG CÓ VAT');

    costLines.push({
      description: description || '',
      supplierName: supplierName || undefined,
      categoryName: effectiveCategoryName,
      serviceCategoryCode: serviceCategoryCode(
        effectiveCategoryName,
        description,
      ),
      quantity: safeQuantity,
      multiplier: safeMultiplier,
      unitPrice: safeUnitPrice,
      vatRate: lineVatRate,
      sourceAmount: amount,
      calculatedAmount,
      isTamperedFormula,
      note: noteParts.length > 0 ? noteParts.join('; ') : undefined,
      sortOrder: costLines.length,
    });
  }

  // Summary fallbacks
  totalRevenue = totalRevenue ?? number(cell('C16'));
  totalProfit = totalProfit ?? number(cell('C17'));
  profitRate = profitRate ?? number(cell('D17'));
  totalCost = totalCost ?? number(cell('G52'));

  // 5. Independent Financial Reconciliation
  const financialReconciliation = computeFinancialReconciliation(
    revenueLines,
    costLines,
    { totalRevenue, totalCost, totalProfit },
    options?.financialTaxRates,
  );

  return {
    'Mã hồ sơ': code,
    'Tên hồ sơ': title,
    'Mã khách hàng': customerCode,
    'Tên khách hàng': customerName,
    'Số điện thoại': phone,
    Email: email,
    'Ngày sinh nhật': dob,
    'Tuyến đường': route,
    'Ngày bắt đầu': startDate,
    'Ngày kết thúc': endDate,
    tourDuration,
    'Mức độ ưu tiên': 'MEDIUM',
    __importFormat: CUSTOMER_BUDGET_FORMAT,
    __businessLineCode: businessLineCode(businessLineName, marketTypeName),
    __businessLineName: businessLineName,
    __marketTypeCode: importMarketTypeCode(marketTypeName) || '',
    __marketTypeName: marketTypeName,
    __revenueLines: revenueLines,
    __costLines: costLines,
    __sourceSummary: {
      totalRevenue,
      totalProfit,
      profitRate,
      totalCost,
    },
    __financialReconciliation: financialReconciliation,
  };
}
