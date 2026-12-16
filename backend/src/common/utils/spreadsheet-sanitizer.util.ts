const FORMULA_INJECTION_PREFIX_REGEX = /^(?:[=+\-@\t\r]| +[=+\-@\t\r])/;

/**
 * Neutralizes spreadsheet formula-injection prefixes (=, +, -, @, leading tabs, carriage returns)
 * so untrusted strings are exported or staged as inert text rather than executable formulas.
 */
export function sanitizeSpreadsheetCellValue(
  value: unknown,
  options: { trim?: boolean } = {},
): string {
  if (value === null || value === undefined) {
    return '';
  }
  const rawStr = String(value);
  const candidate =
    options.trim === false ? rawStr : rawStr.replace(/^ +| +$/g, '');

  if (FORMULA_INJECTION_PREFIX_REGEX.test(candidate)) {
    return `'${candidate}`;
  }
  return options.trim === false ? candidate : candidate.trim();
}

/**
 * Applies formula-injection neutralization across all string cell values of a flat export row,
 * while preserving numeric, boolean, and null/undefined values as typed cells.
 */
export function sanitizeSpreadsheetRowValues<
  T extends Record<string, unknown>,
>(row: T): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    sanitized[key] =
      typeof value === 'string'
        ? sanitizeSpreadsheetCellValue(value, { trim: false })
        : value;
  }
  return sanitized;
}
