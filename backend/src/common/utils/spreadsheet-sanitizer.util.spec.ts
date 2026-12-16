import {
  sanitizeSpreadsheetCellValue,
  sanitizeSpreadsheetRowValues,
} from './spreadsheet-sanitizer.util';

describe('spreadsheet-sanitizer.util', () => {
  it('neutralizes =, +, -, @, tab, and carriage return prefixes with a leading quote', () => {
    expect(sanitizeSpreadsheetCellValue('=cmd|/c calc')).toBe("'=cmd|/c calc");
    expect(sanitizeSpreadsheetCellValue('+SUM(1,2)')).toBe("'+SUM(1,2)");
    expect(sanitizeSpreadsheetCellValue('-1+1')).toBe("'-1+1");
    expect(sanitizeSpreadsheetCellValue('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeSpreadsheetCellValue('\t=1+1')).toBe("'\t=1+1");
    expect(sanitizeSpreadsheetCellValue('\rcmd')).toBe("'\rcmd");
    expect(sanitizeSpreadsheetCellValue('  =1+1')).toBe("'=1+1");
    expect(sanitizeSpreadsheetCellValue('  \t+1')).toBe("'\t+1");
  });

  it('keeps normal strings trimmed and preserves non-string export row values', () => {
    expect(sanitizeSpreadsheetCellValue('  Tour Đà Nẵng  ')).toBe('Tour Đà Nẵng');
    expect(sanitizeSpreadsheetCellValue(null)).toBe('');
    expect(sanitizeSpreadsheetCellValue(undefined)).toBe('');

    expect(
      sanitizeSpreadsheetRowValues({
        code: '=1+1',
        name: 'Tour  Safe',
        amount: -500,
        active: true,
      }),
    ).toEqual({
      code: "'=1+1",
      name: 'Tour  Safe',
      amount: -500,
      active: true,
    });
  });
});
