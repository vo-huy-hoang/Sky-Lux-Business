import { formatCurrency, parseCurrencyAmount } from '@/lib/financial-calculations';

export type ReconciliationTone = 'matched' | 'warning' | 'error' | 'neutral';

export interface ParsedImportReconciliation {
  isImportLog: boolean;
  fileName?: string;
  sourceRevenue?: string;
  sourceCost?: string;
  sourceProfit?: string;
  reconStatus?: string;
  reconLabel?: string;
  reconTone: ReconciliationTone;
  isAnomaly: boolean;
  resolutionNote?: string;
  extraLines: string[];
  cleanedText: string;
}

const RECON_META_MAP: Record<
  string,
  { label: string; tone: ReconciliationTone; isAnomaly: boolean }
> = {
  MATCHED: {
    label: 'Đối soát khớp',
    tone: 'matched',
    isAnomaly: false,
  },
  ROUNDING_TOLERANCE: {
    label: 'Chênh lệch làm tròn',
    tone: 'warning',
    isAnomaly: true,
  },
  MISMATCH: {
    label: 'Lệch số liệu',
    tone: 'error',
    isAnomaly: true,
  },
};

const RESOLUTION_LABEL_MAP: Record<string, string> = {
  USE_CALCULATED: 'Giữ số hệ thống tính',
  USE_CALCULATED_LINES: 'Giữ số hệ thống tính từ dòng chi tiết',
  USE_CALCULATED_ITEMS: 'Giữ số hệ thống tính từ hạng mục',
  USE_SOURCE: 'Giữ số gốc từ file Excel',
  PRESERVE_EXCEL_SUMMARY: 'Giữ tổng hợp gốc từ file Excel',
  KEEP_BOTH: 'Lưu song song để đối chiếu',
};

// Windows-1252 reverse map for bytes 0x80..0x9F that get decoded to high Unicode code points
const CP1252_REVERSE_MAP: Record<number, number> = {
  0x20ac: 0x80,
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85,
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95,
  0x2013: 0x96,
  0x2014: 0x97,
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
};

// Typical UTF-8-as-Latin1/CP1252 mojibake sequences for Vietnamese filenames
const MOJIBAKE_SIGNATURE_RE = /(?:Ã[\u0080-\u00bf]|Â[\u0080-\u00bf]|Ä[\u0080-\u00bf]|Æ[\u0080-\u00bf]|áº|á»)/;

function tryDecodeUtf8Mojibake(raw: string): string {
  const trimmed = raw.trim();
  if (!MOJIBAKE_SIGNATURE_RE.test(trimmed)) {
    return trimmed.normalize('NFC');
  }

  try {
    const bytes = new Uint8Array(trimmed.length);
    for (let i = 0; i < trimmed.length; i += 1) {
      const code = trimmed.charCodeAt(i);
      if (code <= 0xff) {
        bytes[i] = code;
      } else if (CP1252_REVERSE_MAP[code] !== undefined) {
        bytes[i] = CP1252_REVERSE_MAP[code];
      } else {
        return trimmed.normalize('NFC');
      }
    }
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return decoded.normalize('NFC').trim();
  } catch {
    return trimmed.normalize('NFC');
  }
}

function formatCurrencyString(raw: string, currency: string = 'VND'): string {
  const num = parseCurrencyAmount(raw, currency);
  return formatCurrency(num, currency);
}

const IMPORT_HEADER_LINE_RE = /^Import từ:\s*([^;\n]+)/gm;
const HAS_IMPORT_HEADER_RE = /^Import từ:/m;

/**
 * Chuẩn hóa ghi chú điều hành / log import Excel:
 * - Giải mã tên file bị mojibake UTF-8 và chuẩn hóa Unicode NFC (chỉ ở dòng đầu `Import từ:`)
 * - Định dạng số tiền nguồn có đơn vị tiền tệ (không làm méo số đã có ký hiệu tiền tệ)
 * - Loại bỏ hậu tố kỹ thuật "(Delta DT: ..., Delta CP: ..., Delta LN: ...)" từ bản ghi cũ
 */
export function cleanNoteText(
  text?: string | null,
  currency: string = 'VND',
): string {
  if (!text) return '';
  let result = text;

  const isStructuredImportLog = HAS_IMPORT_HEADER_RE.test(result.trimStart());

  if (isStructuredImportLog) {
    result = result.replace(IMPORT_HEADER_LINE_RE, (_match, fname: string) => {
      return `Import từ: ${tryDecodeUtf8Mojibake(fname)}`;
    });

    // Convert semicolons between import metadata items into separate lines
    result = result.split(/;\s*/).join('\n');
  }

  // Format raw numeric amounts only when not already suffixed with a currency symbol
  result = result.replace(
    /(Doanh thu nguồn|Chi phí nguồn|Lợi nhuận nguồn):\s*(-?[0-9][0-9.,]*)(\s*(?:đ|₫|\$|€|VNĐ|VND|USD|EUR|JPY))?/gi,
    (fullMatch, label, numStr, existingCurrency) => {
      if (existingCurrency) {
        return fullMatch;
      }
      return `${label}: ${formatCurrencyString(numStr, currency)}`;
    },
  );

  // Strip technical "(Delta DT: ..., Delta CP: ..., Delta LN: ...)" suffix from legacy import logs
  result = result.replace(/\s*\(Delta\s+DT:[^)]*\)/gi, '');

  return result.trim();
}

function normalizeResolutionValue(raw: string): string {
  const trimmed = raw.trim();
  const mapped = RESOLUTION_LABEL_MAP[trimmed.toUpperCase()];
  return mapped || trimmed;
}

/**
 * Bóc tách log đối soát Excel (`estimate.note` bắt đầu bằng `Import từ:`)
 * thành dữ liệu có cấu trúc để hiển thị thẻ 3 cột và tự động mở rộng khi có sai lệch.
 */
export function parseImportReconciliationNote(
  rawNote?: string | null,
  currency: string = 'VND',
): ParsedImportReconciliation {
  const cleanedText = cleanNoteText(rawNote, currency);
  const isImportLog = HAS_IMPORT_HEADER_RE.test(cleanedText);

  if (!isImportLog) {
    return {
      isImportLog: false,
      reconTone: 'neutral',
      isAnomaly: false,
      extraLines: [],
      cleanedText,
    };
  }

  let fileName: string | undefined;
  let sourceRevenue: string | undefined;
  let sourceCost: string | undefined;
  let sourceProfit: string | undefined;
  let reconStatus: string | undefined;
  let resolutionNote: string | undefined;
  const extraLines: string[] = [];

  const lines = cleanedText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const fileMatch = line.match(/^Import từ:\s*(.+)$/i);
    if (fileMatch) {
      fileName = fileMatch[1].trim();
      continue;
    }

    const revMatch = line.match(/^Doanh thu nguồn:\s*(.+)$/i);
    if (revMatch) {
      sourceRevenue = revMatch[1].trim();
      continue;
    }

    const costMatch = line.match(/^Chi phí nguồn:\s*(.+)$/i);
    if (costMatch) {
      sourceCost = costMatch[1].trim();
      continue;
    }

    const profitMatch = line.match(/^Lợi nhuận nguồn:\s*(.+)$/i);
    if (profitMatch) {
      sourceProfit = profitMatch[1].trim();
      continue;
    }

    const reconMatch = line.match(/^Đối soát tài chính:\s*([A-Z_]+)/i);
    if (reconMatch) {
      reconStatus = reconMatch[1].trim().toUpperCase();
      continue;
    }

    const resolutionMatch = line.match(
      /^(?:Lựa chọn đối soát|Phương án đối soát):\s*(.+)$/i,
    );
    if (resolutionMatch) {
      resolutionNote = normalizeResolutionValue(resolutionMatch[1]);
      continue;
    }

    extraLines.push(line);
  }

  const reconMeta = reconStatus ? RECON_META_MAP[reconStatus] : undefined;
  const reconLabel = reconMeta?.label || (reconStatus ? 'Cần kiểm tra đối soát' : undefined);
  const reconTone: ReconciliationTone = reconMeta
    ? reconMeta.tone
    : reconStatus
      ? 'warning'
      : 'neutral';
  const isAnomaly = reconMeta
    ? reconMeta.isAnomaly
    : Boolean(reconStatus && reconStatus !== 'MATCHED');

  return {
    isImportLog: true,
    fileName,
    sourceRevenue,
    sourceCost,
    sourceProfit,
    reconStatus,
    reconLabel,
    reconTone,
    isAnomaly,
    resolutionNote,
    extraLines,
    cleanedText,
  };
}
