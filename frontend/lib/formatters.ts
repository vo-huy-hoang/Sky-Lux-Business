/**
 * Canonical formatters for dates, times, and currency amounts.
 * Pure in-process functions with graceful fallbacks.
 */

import { formatCurrency as baseFormatCurrency, FormatCurrencyOptions } from './financial-calculations';

function resolveValidDate(value?: string | number | Date | null): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Format a date/time to 'DD/MM/YYYY HH:mm' (Vietnamese standard).
 * The second parameter is fallback?: unknown to be fully compatible with Ant Design Table render callbacks.
 */
export function formatDateTime(
  value?: string | number | Date | null,
  fallback?: unknown,
): string {
  const fallbackStr = typeof fallback === 'string' ? fallback : '-';
  const d = resolveValidDate(value);
  if (!d) return fallbackStr;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/**
 * Format a date/time with seconds ('DD/MM/YYYY HH:mm:ss'), e.g. for Audit Logs.
 */
export function formatDateTimeWithSeconds(
  value?: string | number | Date | null,
  fallback?: unknown,
): string {
  const fallbackStr = typeof fallback === 'string' ? fallback : '-';
  const d = resolveValidDate(value);
  if (!d) return fallbackStr;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/**
 * Format a date/time using default locale formatting (`vi-VN`), e.g. for change requests.
 */
export function formatDateTimeLocale(
  value?: string | number | Date | null,
  fallback: string = '-',
): string {
  const d = resolveValidDate(value);
  if (!d) return fallback;
  return d.toLocaleString('vi-VN');
}

/**
 * Format a date to 'DD/MM/YYYY HH:mm' (or fallback).
 */
export function formatDate(
  value?: string | number | Date | null,
  fallback?: unknown,
): string {
  return formatDateTime(value, fallback);
}

/**
 * Format a date to compact 'DD/MM/YYYY' without time component.
 */
export function compactDate(
  value?: string | number | Date | null,
  fallback?: unknown,
): string {
  const fallbackStr = typeof fallback === 'string' ? fallback : '-';
  const d = resolveValidDate(value);
  if (!d) return fallbackStr;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

/**
 * Alias for compactDate ('DD/MM/YYYY').
 */
export function formatDateOnly(
  value?: string | number | Date | null,
  fallback?: unknown,
): string {
  return compactDate(value, fallback);
}

/**
 * Format a monetary amount to Vietnamese Dong standard format (e.g. '1.500.000 ₫' or '1.500.000 đ').
 */
export function formatVND(
  amount?: number | string | null,
  fallback: string = '0 ₫',
): string {
  if (amount === undefined || amount === null || amount === '') return fallback;
  let num: number;
  if (typeof amount === 'number') {
    num = amount;
  } else {
    const trimmed = String(amount).trim();
    if (/^-?\d{1,3}(?:\.\d{3})+$/.test(trimmed)) {
      num = Number(trimmed.replace(/\./g, ''));
    } else {
      num = Number(trimmed.replace(/,/g, ''));
    }
  }
  if (!Number.isFinite(num)) return fallback;
  return new Intl.NumberFormat('vi-VN').format(Math.round(num)) + ' ₫';
}

/**
 * Format numeric values for Import preview tables (without currency suffix),
 * returning '-' on empty values and preserving unparseable raw text (including strings like 'Tour 3N2Đ').
 */
export function formatPreviewAmount(
  value?: number | string | null,
  fallback: string = '-',
): string {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number') {
    return Number.isFinite(value)
      ? baseFormatCurrency(value, { showSymbol: false, fallback })
      : fallback;
  }
  const clean = String(value).trim().replace(/\./g, '').replace(/,/g, '.');
  if (/^-?\d+(?:\.\d+)?$/.test(clean)) {
    const parsed = Number(clean);
    if (Number.isFinite(parsed)) {
      return baseFormatCurrency(parsed, { showSymbol: false, fallback });
    }
  }
  return String(value);
}

/**
 * Format VND amounts into millions without unit suffix (e.g. 60_000_000 -> '60').
 */
export function formatMillionsVnd(value?: number | null): string {
  return baseFormatCurrency(Math.round((Number(value) || 0) / 1_000_000), {
    showSymbol: false,
  });
}

/**
 * Format a monetary amount with currency support (defaults to VND).
 */
export function formatCurrency(
  amount?: number | string | null,
  currencyOrOptions: string | FormatCurrencyOptions = 'VND',
): string {
  return baseFormatCurrency(amount, currencyOrOptions);
}
