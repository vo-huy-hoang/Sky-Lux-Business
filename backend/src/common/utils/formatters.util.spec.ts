import {
  formatVnd,
  formatVndCurrency,
  toIsoDateOnly,
  toIsoDateOnlyOrToday,
} from './formatters.util';

describe('formatters.util', () => {
  it('formats Vietnamese VND amounts consistently across callers', () => {
    expect(formatVnd(1250000)).toBe('1.250.000 đ');
    expect(formatVnd(undefined)).toBe('0 đ');
    expect(formatVndCurrency(500000)).toContain('500.000');
  });

  it('normalizes ISO date strings and Dates to YYYY-MM-DD', () => {
    expect(toIsoDateOnly('2026-12-10T15:30:00Z')).toBe('2026-12-10');
    expect(toIsoDateOnly('2026-01-01T01:00:00+07:00')).toBe('2026-01-01');
    expect(toIsoDateOnly(new Date('2026-08-19T00:00:00Z'))).toBe('2026-08-19');
    expect(toIsoDateOnly(null)).toBeNull();
    expect(toIsoDateOnly('   ')).toBeNull();
    expect(toIsoDateOnly('invalid-date')).toBeNull();
    expect(toIsoDateOnlyOrToday('   ')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(toIsoDateOnlyOrToday(undefined)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
