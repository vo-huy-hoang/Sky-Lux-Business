import {
  sanitizeContentDispositionFilename,
  sanitizeFileName,
} from './filename.util';

describe('filename.util', () => {
  it('corrects latin1-mangled Vietnamese filename from NFD', () => {
    const nfd = '1908 DỰ TRÙ MẪU - APP.xlsx'.normalize('NFD');
    const latin1Mangled = Buffer.from(nfd, 'utf8').toString('latin1');
    expect(sanitizeFileName(latin1Mangled)).toBe('1908 DỰ TRÙ MẪU - APP.xlsx');
  });

  it('corrects latin1-mangled Vietnamese filename from NFC', () => {
    const nfc = '1908 DỰ TRÙ MẪU - APP.xlsx'.normalize('NFC');
    const latin1Mangled = Buffer.from(nfc, 'utf8').toString('latin1');
    expect(sanitizeFileName(latin1Mangled)).toBe('1908 DỰ TRÙ MẪU - APP.xlsx');
  });

  it('preserves plain ASCII filenames', () => {
    expect(sanitizeFileName('budget-sample.xlsx')).toBe('budget-sample.xlsx');
  });

  it('preserves already valid UTF-8 filenames', () => {
    expect(sanitizeFileName('Dự toán tour 2026.xlsx')).toBe(
      'Dự toán tour 2026.xlsx',
    );
  });

  it('handles empty input gracefully', () => {
    expect(sanitizeFileName('')).toBe('');
  });

  describe('sanitizeContentDispositionFilename', () => {
    it('strips quotes, semicolons, CR, LF, control characters, and directory traversals', () => {
      const injected = '../../evil; name="hack"\r\nX-Injected: 1\nreport.pdf';
      const safe = sanitizeContentDispositionFilename(injected);
      expect(safe).not.toMatch(/["\r\n;]/);
      expect(safe).not.toContain('..');
      expect(safe).toBe('evil_ name=_hack___X-Injected: 1_report.pdf');
    });

    it('uses basename across Windows or POSIX paths and falls back cleanly', () => {
      expect(
        sanitizeContentDispositionFilename('folder\\sub\\tệp; "mới"\r\n.pdf'),
      ).toBe('tệp_ _mới___.pdf');
      expect(sanitizeContentDispositionFilename('\r\n";\x00')).toBe('file');
      expect(sanitizeContentDispositionFilename('')).toBe('file');
      expect(sanitizeContentDispositionFilename('   ')).toBe('file');
    });
  });
});
