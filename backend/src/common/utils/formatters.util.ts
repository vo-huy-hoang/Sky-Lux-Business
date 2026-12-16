export function formatVnd(
  amount?: number | null,
  unitLabel = 'đ',
): string {
  const numeric = amount === undefined || amount === null ? 0 : Number(amount);
  const safeValue = Number.isFinite(numeric) ? Math.round(numeric) : 0;
  return `${new Intl.NumberFormat('vi-VN').format(safeValue)} ${unitLabel}`;
}

export function formatVndCurrency(amount?: number | null): string {
  const numeric = amount === undefined || amount === null ? 0 : Number(amount);
  const safeValue = Number.isFinite(numeric) ? numeric : 0;
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(safeValue);
}

const BUSINESS_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function formatDateInBusinessTz(date: Date): string {
  if (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  ) {
    return date.toISOString().slice(0, 10);
  }
  return BUSINESS_DATE_FORMATTER.format(date);
}

export function toIsoDateOnly(
  value?: string | Date | null,
): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : formatDateInBusinessTz(value);
  }
  const str = String(value).trim();
  if (!str) {
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : formatDateInBusinessTz(parsed);
}

export function toIsoDateOnlyOrToday(value?: string | Date | null): string {
  return toIsoDateOnly(value) ?? BUSINESS_DATE_FORMATTER.format(new Date());
}
