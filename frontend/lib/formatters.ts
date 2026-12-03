/**
 * Canonical formatters for dates, times, and currency amounts.
 * Pure in-process functions with graceful fallbacks.
 */

import { formatCurrency as baseFormatCurrency, FormatCurrencyOptions } from './financial-calculations';

/**
 * Format a date/time to 'DD/MM/YYYY HH:mm' (Vietnamese standard).
 * The second parameter is fallback?: unknown to be fully compatible with Ant Design Table render callbacks.
 */
export function formatDateTime(
  value?: string | number | Date | null,
  fallback?: unknown,
): string {
  const fallbackStr = typeof fallback === 'string' ? fallback : '-';
  if (!value) return fallbackStr;
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return fallbackStr;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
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
  if (!value) return fallbackStr;
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return fallbackStr;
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
  const num = typeof amount === 'string' ? Number(amount.replace(/,/g, '')) : amount;
  if (isNaN(num)) return fallback;
  return new Intl.NumberFormat('vi-VN').format(Math.round(num)) + ' ₫';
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
