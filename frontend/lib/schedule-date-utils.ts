import dayjs, { Dayjs } from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';

dayjs.extend(customParseFormat);

const ACCEPTED_SCHEDULE_FORMATS = [
  'YYYY-MM-DD',
  'DD/MM/YYYY',
  'D/M/YYYY',
  'DD-MM-YYYY',
  'D-M-YYYY',
  'YYYY/MM/DD',
];

export const SCHEDULE_RANGE_ORDER_ERROR =
  'Ngày kết thúc phải sau hoặc bằng Ngày khởi hành';

export function parseScheduleDateInput(rawValue: unknown): Dayjs | null {
  if (!rawValue) return null;
  if (dayjs.isDayjs(rawValue)) return rawValue.isValid() ? rawValue : null;

  const trimmed = String(rawValue).trim();
  if (!trimmed) return null;

  const candidate = /^\d{4}-\d{2}-\d{2}/.test(trimmed)
    ? trimmed.slice(0, 10)
    : trimmed;
  const parsed = dayjs(candidate, ACCEPTED_SCHEDULE_FORMATS, true);
  return parsed.isValid() ? parsed : null;
}

export function formatScheduleDateIso(rawValue: unknown): string {
  const parsed = parseScheduleDateInput(rawValue);
  return parsed ? parsed.format('YYYY-MM-DD') : '';
}

export function formatScheduleDateDisplay(
  rawValue?: string | null,
  fallback = 'Chưa rõ',
): string {
  if (!rawValue || rawValue === '-') return fallback;
  const parsed = parseScheduleDateInput(rawValue);
  return parsed ? parsed.format('DD/MM/YYYY') : String(rawValue);
}

export function isScheduleRangeOrderValid(
  startValue: unknown,
  endValue: unknown,
): boolean {
  const start = parseScheduleDateInput(startValue);
  const end = parseScheduleDateInput(endValue);
  if (!start || !end) return true;
  return !end.startOf('day').isBefore(start.startOf('day'));
}
