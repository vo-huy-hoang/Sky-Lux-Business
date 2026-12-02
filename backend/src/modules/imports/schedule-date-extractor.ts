import * as xlsx from 'xlsx';

export type IsoCalendarDate = string; // strictly 'YYYY-MM-DD'

export type ScheduleDateExtractionSource =
  | 'LABELED_RANGE'
  | 'LABELED_SEPARATE_CELLS'
  | 'CELL_SCAN_RANGE'
  | 'SINGLE_DAY'
  | 'DURATION_INFERRED'
  | 'LEGACY_CELL'
  | 'NONE';

export interface ScheduleDateExtractionResult {
  startDate?: IsoCalendarDate;
  endDate?: IsoCalendarDate;
  source: ScheduleDateExtractionSource;
  warnings: string[];
  consumedCells?: string[];
}

export interface ExtractWorkbookScheduleOptions {
  costHeaderRow: number;
  maxCol?: number;
  tourDuration?: string;
  fallbackRangeCell?: string;
  referenceYear?: number;
}

const START_LABELS = [
  'NGÀY BẮT ĐẦU',
  'NGÀY KHỞI HÀNH',
  'NGÀY ĐI',
  'TỪ NGÀY',
  'START DATE',
];

const END_LABELS = [
  'NGÀY KẾT THÚC',
  'NGÀY VỀ',
  'ĐẾN NGÀY',
  'END DATE',
];

const RANGE_LABELS = [
  'THỜI GIAN TOUR',
  'THỜI GIAN',
  'NGÀY ĐI/VỀ',
  'NGÀY TOUR',
  'NGÀY',
];

const BIRTH_DATE_LABELS = [
  'NGÀY SINH',
  'SINH NHẬT',
  'NĂM SINH',
  'DOB',
  'DATE OF BIRTH',
];

function cellText(value: unknown): string {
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

function formatValidCalendarDate(
  year: number,
  month: number,
  day: number,
): IsoCalendarDate | undefined {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1900 ||
    year > 2200 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return undefined;
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return undefined;
  }

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function expandTwoDigitYear(shortYear: number): number {
  return shortYear >= 70 ? 1900 + shortYear : 2000 + shortYear;
}

/**
 * Pure calendar date normalizer returning strict 'YYYY-MM-DD'.
 * Never invokes US-locale Date.parse() on slash-separated strings and never
 * shifts local-midnight Dates backward via .toISOString().
 */
export function normalizeCalendarDate(
  input: unknown,
  options?: { defaultYear?: number },
): IsoCalendarDate | undefined {
  if (input === undefined || input === null || input === '') {
    return undefined;
  }

  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return undefined;
    const isUtcMidnight =
      input.getUTCHours() === 0 &&
      input.getUTCMinutes() === 0 &&
      input.getUTCSeconds() === 0 &&
      input.getUTCMilliseconds() === 0;
    const year = isUtcMidnight ? input.getUTCFullYear() : input.getFullYear();
    const month = isUtcMidnight ? input.getUTCMonth() + 1 : input.getMonth() + 1;
    const day = isUtcMidnight ? input.getUTCDate() : input.getDate();
    return formatValidCalendarDate(year, month, day);
  }

  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 1 || input > 2958465) {
      return undefined;
    }
    const parsed = xlsx.SSF.parse_date_code(input);
    if (!parsed) return undefined;
    return formatValidCalendarDate(parsed.y, parsed.m, parsed.d);
  }

  if (typeof input !== 'string') {
    return undefined;
  }

  const raw = input.trim();
  if (!raw) return undefined;

  // 1. Strict YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD (optionally followed by T... time component)
  const isoMatch = raw.match(
    /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})(?:[T\s].*)?$/,
  );
  if (isoMatch) {
    return formatValidCalendarDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
    );
  }

  // 2. Vietnamese day-first DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY
  const dmy4Match = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy4Match) {
    return formatValidCalendarDate(
      Number(dmy4Match[3]),
      Number(dmy4Match[2]),
      Number(dmy4Match[1]),
    );
  }

  // 3. Vietnamese day-first with 2-digit year DD/MM/YY, DD-MM-YY, DD.MM.YY
  const dmy2Match = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2})$/);
  if (dmy2Match) {
    return formatValidCalendarDate(
      expandTwoDigitYear(Number(dmy2Match[3])),
      Number(dmy2Match[2]),
      Number(dmy2Match[1]),
    );
  }

  // 4. Day-month without year (DD/MM, DD-MM, DD.MM) when defaultYear provided
  if (options?.defaultYear) {
    const dmMatch = raw.match(/^(\d{1,2})[./-](\d{1,2})$/);
    if (dmMatch) {
      return formatValidCalendarDate(
        options.defaultYear,
        Number(dmMatch[2]),
        Number(dmMatch[1]),
      );
    }
  }

  return undefined;
}

interface ParsedDateTokenParts {
  day: number;
  month: number;
  year?: number;
}

function parseDateTokenParts(token: string): ParsedDateTokenParts | undefined {
  const clean = token.trim();
  const iso = clean.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    return formatValidCalendarDate(y, m, d) ? { year: y, month: m, day: d } : undefined;
  }

  const dmy4 = clean.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy4) {
    const d = Number(dmy4[1]);
    const m = Number(dmy4[2]);
    const y = Number(dmy4[3]);
    return formatValidCalendarDate(y, m, d) ? { year: y, month: m, day: d } : undefined;
  }

  const dmy2 = clean.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2})$/);
  if (dmy2) {
    const d = Number(dmy2[1]);
    const m = Number(dmy2[2]);
    const y = expandTwoDigitYear(Number(dmy2[3]));
    return formatValidCalendarDate(y, m, d) ? { year: y, month: m, day: d } : undefined;
  }

  const dm = clean.match(/^(\d{1,2})[./-](\d{1,2})$/);
  if (dm) {
    const d = Number(dm[1]);
    const m = Number(dm[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return { month: m, day: d };
    }
  }

  return undefined;
}

function stripSchedulePrefixes(rawText: string): string {
  return rawText
    .replace(
      /^(?:thời\s*gian\s*(?:tour)?|ngày\s*(?:bắt\s*đầu|khởi\s*hành|đi\/về|đi|về|kết\s*thúc|tour)?|từ\s*ngày|từ|khởi\s*hành)\s*[:：\-]?\s*/iu,
      '',
    )
    .replace(/^từ\s+/iu, '')
    .trim();
}

const DATE_TOKEN_PATTERN =
  '(?:\\d{4}[./-]\\d{1,2}[./-]\\d{1,2}|\\d{1,2}[./-]\\d{1,2}[./-]\\d{4}|\\d{1,2}[./-]\\d{1,2}[./-]\\d{2}|\\d{1,2}[./-]\\d{1,2})';
const RANGE_REGEX = new RegExp(
  `(${DATE_TOKEN_PATTERN})\\s*(?:[-–—~]|đến(?:\\s+ngày)?|tới(?:\\s+ngày)?|->|to)\\s*(${DATE_TOKEN_PATTERN})`,
  'iu',
);
const SAME_MONTH_SHORTHAND_RANGE_REGEX =
  /(?<![\d./-])(\d{1,2})\s*[-–—]\s*(\d{1,2})[./](\d{1,2})(?:[./](\d{4}|\d{2}))?(?![\d./-])/;
const SINGLE_DATE_IN_TEXT_REGEX = new RegExp(
  '(?:\\d{4}[./-]\\d{1,2}[./-]\\d{1,2}|\\d{1,2}[./-]\\d{1,2}[./-]\\d{4}|\\d{1,2}[./-]\\d{1,2}[./-]\\d{2})',
  'u',
);

export function extractScheduleRangeFromText(
  value: unknown,
  options?: { referenceYear?: number },
): {
  startDate?: IsoCalendarDate;
  endDate?: IsoCalendarDate;
  explicitRange: boolean;
} {
  if (value instanceof Date || typeof value === 'number') {
    const single = normalizeCalendarDate(value);
    return single
      ? { startDate: single, explicitRange: false }
      : { explicitRange: false };
  }

  const raw = cellText(value);
  if (!raw) return { explicitRange: false };

  const cleaned = stripSchedulePrefixes(raw);
  const shorthandMatch = cleaned.match(SAME_MONTH_SHORTHAND_RANGE_REGEX);
  if (shorthandMatch) {
    const startDay = Number(shorthandMatch[1]);
    const endDay = Number(shorthandMatch[2]);
    const month = Number(shorthandMatch[3]);
    const yearToken = shorthandMatch[4];
    const year = yearToken
      ? yearToken.length === 2
        ? expandTwoDigitYear(Number(yearToken))
        : Number(yearToken)
      : (options?.referenceYear ?? new Date().getFullYear());

    if (startDay <= endDay) {
      const startDate = formatValidCalendarDate(year, month, startDay);
      const endDate = formatValidCalendarDate(year, month, endDay);
      if (startDate && endDate) {
        return { startDate, endDate, explicitRange: true };
      }
    }
  }

  const rangeMatch = cleaned.match(RANGE_REGEX);
  if (rangeMatch) {
    const startParts = parseDateTokenParts(rangeMatch[1]);
    const endParts = parseDateTokenParts(rangeMatch[2]);
    if (startParts && endParts) {
      const crossesCalendarYear =
        endParts.month < startParts.month ||
        (endParts.month === startParts.month && endParts.day < startParts.day);

      const fallbackYear = options?.referenceYear ?? new Date().getFullYear();

      const endYear =
        endParts.year ??
        (startParts.year
          ? startParts.year + (crossesCalendarYear ? 1 : 0)
          : fallbackYear);
      const startYear =
        startParts.year ??
        (endParts.year
          ? endParts.year - (crossesCalendarYear ? 1 : 0)
          : crossesCalendarYear
            ? endYear - 1
            : endYear);

      const startDate = formatValidCalendarDate(
        startYear,
        startParts.month,
        startParts.day,
      );
      const endDate = formatValidCalendarDate(
        endYear,
        endParts.month,
        endParts.day,
      );

      if (startDate && endDate) {
        return { startDate, endDate, explicitRange: true };
      }
    }
  }

  // Fallback to single explicit full date inside string (e.g. "Ngày: 15/12/2026")
  const directNormalized = normalizeCalendarDate(cleaned);
  if (directNormalized) {
    return { startDate: directNormalized, explicitRange: false };
  }

  const singleMatch = cleaned.match(SINGLE_DATE_IN_TEXT_REGEX);
  if (singleMatch) {
    const single = normalizeCalendarDate(singleMatch[0]);
    if (single) {
      return { startDate: single, explicitRange: false };
    }
  }

  return { explicitRange: false };
}

/**
 * Derives endDate from startDate and a duration string such as "4 ngày 3 đêm" or "3N2Đ".
 * Clamps N >= 1 so "1 ngày" returns startDate.
 */
export function deriveEndDateFromDuration(
  startDate: IsoCalendarDate,
  tourDuration?: string,
): IsoCalendarDate | undefined {
  const normalizedStart = normalizeCalendarDate(startDate);
  if (!normalizedStart || !tourDuration) return undefined;

  const durationText = tourDuration.trim();
  const match =
    durationText.match(/(\d+)\s*ngày/i) ||
    durationText.match(/(\d+)\s*n(?:\s*\d+\s*[dđ])?\b/i);
  if (!match) return undefined;

  const totalDays = Math.max(1, Number(match[1]));
  if (!Number.isFinite(totalDays) || totalDays > 365) return undefined;

  const [y, m, d] = normalizedStart.split('-').map(Number);
  const endProbe = new Date(Date.UTC(y, m - 1, d + (totalDays - 1)));
  return formatValidCalendarDate(
    endProbe.getUTCFullYear(),
    endProbe.getUTCMonth() + 1,
    endProbe.getUTCDate(),
  );
}

export function isBirthDateLabel(label: unknown): boolean {
  const upper = cellText(label).toUpperCase();
  if (!upper) return false;
  return BIRTH_DATE_LABELS.some((keyword) => upper.includes(keyword));
}

function classifyScheduleLabel(
  rawCellVal: unknown,
): 'START' | 'END' | 'RANGE' | null {
  const upper = cellText(rawCellVal).toUpperCase();
  if (!upper || isBirthDateLabel(upper)) return null;

  if (START_LABELS.some((lbl) => upper.includes(lbl))) return 'START';
  if (END_LABELS.some((lbl) => upper.includes(lbl))) return 'END';
  if (
    RANGE_LABELS.some(
      (lbl) =>
        lbl === 'NGÀY'
          ? /^NGÀY\s*[:：]/.test(upper) || upper === 'NGÀY'
          : upper.includes(lbl),
    )
  ) {
    return 'RANGE';
  }
  return null;
}

function isOtherLabelCell(rawCellVal: unknown): boolean {
  const str = cellText(rawCellVal);
  if (!str) return false;
  if (classifyScheduleLabel(str) !== null || isBirthDateLabel(str)) {
    return true;
  }
  const upper = str.toUpperCase();
  return (
    upper.includes('KHÁCH HÀNG') ||
    upper.includes('ĐIỆN THOẠI') ||
    upper.includes('SỐ ĐT') ||
    upper.includes('EMAIL') ||
    upper.includes('TUYẾN') ||
    upper.includes('HÀNH TRÌNH') ||
    upper.includes('MẢNG') ||
    upper.includes('LOẠI HÌNH')
  );
}

function readCellDateOrRange(
  sheet: xlsx.WorkSheet,
  r: number,
  c: number,
  referenceYear?: number,
): {
  startDate?: IsoCalendarDate;
  endDate?: IsoCalendarDate;
  explicitRange: boolean;
  addr: string;
} {
  const addr = xlsx.utils.encode_cell({ r, c });
  const raw = sheet[addr]?.v;
  if (raw === undefined || raw === null || raw === '') {
    return { explicitRange: false, addr };
  }
  const parsed = extractScheduleRangeFromText(raw, { referenceYear });
  return { ...parsed, addr };
}

/**
 * Scans workbook metadata rows (0 .. costHeaderRow - 1) to extract schedule dates
 * using label-aware scanning before falling back to unlabeled ranges or legacy fixed cells.
 */
export function extractScheduleDatesFromWorkbookSheet(
  sheet: xlsx.WorkSheet,
  options: ExtractWorkbookScheduleOptions,
): ScheduleDateExtractionResult {
  const maxCol = options.maxCol ?? 15;
  const warnings: string[] = [];
  const consumedCells: string[] = [];

  let startDate: IsoCalendarDate | undefined;
  let endDate: IsoCalendarDate | undefined;
  let source: ScheduleDateExtractionSource = 'NONE';

  // Phase 1: Labeled schedule scanning above costHeaderRow
  for (let r = 0; r < options.costHeaderRow; r++) {
    for (let c = 0; c <= maxCol; c++) {
      const addr = xlsx.utils.encode_cell({ r, c });
      const rawVal = sheet[addr]?.v;
      const labelType = classifyScheduleLabel(rawVal);
      if (!labelType) continue;

      // Try inline value in the same cell first (only if string has date content after label)
      const rawStr = cellText(rawVal);
      const hasInlineContent = /[:：\d]/.test(rawStr);
      let candidate = hasInlineContent
        ? extractScheduleRangeFromText(rawVal, {
            referenceYear: options.referenceYear,
          })
        : { explicitRange: false as boolean, startDate: undefined, endDate: undefined };

      let candidateAddr = addr;

      // Scan up to 3 adjacent cells to the right if inline had no date
      if (!candidate.startDate) {
        for (let offset = 1; offset <= 3 && c + offset <= maxCol; offset++) {
          const rightAddr = xlsx.utils.encode_cell({ r, c: c + offset });
          const rightRaw = sheet[rightAddr]?.v;
          if (rightRaw === undefined || rightRaw === null || rightRaw === '') {
            continue;
          }
          if (isOtherLabelCell(rightRaw)) {
            break;
          }
          const rightParsed = readCellDateOrRange(
            sheet,
            r,
            c + offset,
            options.referenceYear,
          );
          if (rightParsed.startDate) {
            candidate = rightParsed;
            candidateAddr = rightAddr;
            break;
          }
          // Non-date text like "4 ngày 3 đêm" or separator text -> keep scanning or break
          if (typeof rightRaw === 'string' && !/đến|tới|~|-/i.test(rightRaw)) {
            break;
          }
        }
      }

      if (!candidate.startDate) continue;

      consumedCells.push(candidateAddr);

      if (labelType === 'RANGE') {
        if (candidate.explicitRange && candidate.endDate) {
          startDate = startDate ?? candidate.startDate;
          endDate = endDate ?? candidate.endDate;
          source = 'LABELED_RANGE';
        } else {
          startDate = startDate ?? candidate.startDate;
          if (source === 'NONE') source = 'LABELED_SEPARATE_CELLS';
        }
      } else if (labelType === 'START') {
        startDate = startDate ?? candidate.startDate;
        if (candidate.explicitRange && candidate.endDate) {
          endDate = endDate ?? candidate.endDate;
          source = 'LABELED_RANGE';
        } else if (source === 'NONE') {
          source = 'LABELED_SEPARATE_CELLS';
        }
      } else if (labelType === 'END') {
        endDate = endDate ?? (candidate.endDate || candidate.startDate);
        if (source === 'NONE') source = 'LABELED_SEPARATE_CELLS';
      }
    }
  }

  // Phase 2: Unlabeled range scan across metadata rows (skipping DOB rows/cells)
  if (!startDate) {
    for (let r = 0; r < options.costHeaderRow; r++) {
      let rowHasBirthLabel = false;
      for (let c = 0; c <= maxCol; c++) {
        const addr = xlsx.utils.encode_cell({ r, c });
        if (isBirthDateLabel(sheet[addr]?.v)) {
          rowHasBirthLabel = true;
          break;
        }
      }
      if (rowHasBirthLabel) continue;

      for (let c = 0; c <= maxCol; c++) {
        const addr = xlsx.utils.encode_cell({ r, c });
        const rawVal = sheet[addr]?.v;
        if (typeof rawVal !== 'string') continue;

        const parsed = extractScheduleRangeFromText(rawVal, {
          referenceYear: options.referenceYear,
        });
        if (parsed.explicitRange && parsed.startDate && parsed.endDate) {
          startDate = parsed.startDate;
          endDate = parsed.endDate;
          source = 'CELL_SCAN_RANGE';
          consumedCells.push(addr);
          break;
        }
      }
      if (startDate) break;
    }
  }

  // Phase 3: Legacy fallback cell (e.g. 'F11')
  if (!startDate && options.fallbackRangeCell) {
    const legacyRaw = sheet[options.fallbackRangeCell]?.v;
    if (legacyRaw !== undefined && legacyRaw !== null && legacyRaw !== '') {
      const legacyParsed = extractScheduleRangeFromText(legacyRaw, {
        referenceYear: options.referenceYear,
      });
      if (legacyParsed.startDate) {
        startDate = legacyParsed.startDate;
        endDate = legacyParsed.endDate;
        source = 'LEGACY_CELL';
        consumedCells.push(options.fallbackRangeCell);
      }
    }
  }

  // Phase 4: End-date inference (duration or single-day) when startDate resolved without endDate
  if (startDate && !endDate) {
    const derivedEnd = deriveEndDateFromDuration(
      startDate,
      options.tourDuration,
    );
    if (derivedEnd) {
      endDate = derivedEnd;
      source = 'DURATION_INFERRED';
    } else {
      endDate = startDate;
      if (source !== 'LABELED_SEPARATE_CELLS') {
        source = 'SINGLE_DAY';
      }
    }
  }

  if (!startDate) {
    warnings.push('MISSING_SCHEDULE_DATE');
  }

  return {
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    source,
    warnings,
    consumedCells,
  };
}

/**
 * Validates and normalizes startDate / endDate inputs for import staging rows.
 */
export function extractDatesFromStagingRecord(params: {
  rawStartDate?: unknown;
  rawEndDate?: unknown;
  tourDuration?: unknown;
  referenceYear?: number;
}): {
  startDate?: IsoCalendarDate;
  endDate?: IsoCalendarDate;
  startDateInvalid: boolean;
  endDateInvalid: boolean;
  invalidRangeOrder: boolean;
} {
  const hasRawStart = cellText(params.rawStartDate) !== '' || params.rawStartDate instanceof Date || typeof params.rawStartDate === 'number';
  const hasRawEnd = cellText(params.rawEndDate) !== '' || params.rawEndDate instanceof Date || typeof params.rawEndDate === 'number';

  let startDate = hasRawStart
    ? normalizeCalendarDate(params.rawStartDate, {
        defaultYear: params.referenceYear,
      })
    : undefined;
  let endDate = hasRawEnd
    ? normalizeCalendarDate(params.rawEndDate, {
        defaultYear: params.referenceYear,
      })
    : undefined;

  let startDateInvalid = false;
  let endDateInvalid = false;

  if (hasRawStart && !startDate && typeof params.rawStartDate === 'string') {
    const rangeFallback = extractScheduleRangeFromText(params.rawStartDate, {
      referenceYear: params.referenceYear,
    });
    if (rangeFallback.startDate) {
      startDate = rangeFallback.startDate;
      if (!hasRawEnd && rangeFallback.endDate) {
        endDate = rangeFallback.endDate;
      }
    } else {
      startDateInvalid = true;
    }
  } else if (hasRawStart && !startDate) {
    startDateInvalid = true;
  }

  if (hasRawEnd && !endDate) {
    endDateInvalid = true;
  }

  if (startDate && !endDate && !hasRawEnd && params.tourDuration) {
    const derived = deriveEndDateFromDuration(
      startDate,
      cellText(params.tourDuration),
    );
    if (derived) {
      endDate = derived;
    }
  }

  const invalidRangeOrder = Boolean(
    startDate && endDate && endDate < startDate,
  );

  return {
    startDate,
    endDate,
    startDateInvalid,
    endDateInvalid,
    invalidRangeOrder,
  };
}
