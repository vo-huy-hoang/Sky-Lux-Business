import { TextDecoder, TextEncoder } from 'util';
import * as XLSX from 'xlsx';
import {
  buildPdfBrandHeaderCell,
  loadCustomLogoDataUrl,
  renderBrandedPdfBlob,
  resolvePdfOrganizationBrand,
} from '@/lib/pdf-organization-brand';
import { buildReportExcel, buildReportPdf } from '@/lib/report-file-export';

if (typeof globalThis.TextDecoder === 'undefined') {
  Object.assign(globalThis, { TextDecoder, TextEncoder });
}

// Minimal valid 1x1 transparent PNG data URL (magic header: iVBORw0KGgo)
const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
// Valid JPEG header prefix (/9j/)
const VALID_JPEG_DATA_URL =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRof';

describe('pdf-organization-brand', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('prioritizes custom organization logo when uploaded', async () => {
    const loadCustomLogo = jest.fn().mockResolvedValue(VALID_PNG_DATA_URL);

    const brand = await resolvePdfOrganizationBrand({
      fetchBranding: async () => ({
        name: 'Sky-Lux Travel Corporation',
        logoUrl: VALID_PNG_DATA_URL,
      }),
      getFallbackOrganizationName: () => 'Fallback Corp',
      loadCustomLogo,
    });

    expect(loadCustomLogo).toHaveBeenCalledWith(VALID_PNG_DATA_URL);
    expect(brand).toEqual({
      logoDataUrl: VALID_PNG_DATA_URL,
      organizationName: 'Sky-Lux Travel Corporation',
    });
    expect(
      buildPdfBrandHeaderCell(brand, { width: 145, fit: [130, 42] }),
    ).toEqual({
      width: 145,
      stack: [{ image: VALID_PNG_DATA_URL, fit: [130, 42] }],
    });
  });

  it('falls back to organization name without loading any default image when logoUrl is empty', async () => {
    const loadCustomLogo = jest.fn();

    const brand = await resolvePdfOrganizationBrand({
      fetchBranding: async () => ({
        name: 'Công ty TNHH Du lịch Á Châu',
        logoUrl: null,
      }),
      getFallbackOrganizationName: () => 'Ignored Session Name',
      loadCustomLogo,
    });

    expect(loadCustomLogo).not.toHaveBeenCalled();
    expect(brand).toEqual({
      organizationName: 'Công ty TNHH Du lịch Á Châu',
    });
    expect(
      buildPdfBrandHeaderCell(brand, { width: 145, fit: [130, 42] }),
    ).toEqual({
      text: 'Công ty TNHH Du lịch Á Châu',
      bold: true,
      fontSize: 11,
      color: '#075d49',
      lineHeight: 1.2,
      margin: [0, 0, 8, 0],
      width: 145,
    });
  });

  it('reduces font size cleanly for long organization names', () => {
    const cell = buildPdfBrandHeaderCell(
      { organizationName: 'Công ty Cổ phần Du lịch Quốc tế Á Châu Toàn Cầu' },
      { width: 125, fit: [115, 40] },
    );
    expect(cell).toEqual(
      expect.objectContaining({
        fontSize: 9.5,
        margin: [0, 0, 8, 0],
      }),
    );
  });

  it('degrades to organization name when custom logo fails to load', async () => {
    const brand = await resolvePdfOrganizationBrand({
      fetchBranding: async () => ({
        name: 'Công ty TNHH Du lịch Á Châu',
        logoUrl: 'https://broken.example/logo.png',
      }),
      loadCustomLogo: jest.fn().mockRejectedValue(new Error('Network failed')),
    });

    expect(brand).toEqual({
      organizationName: 'Công ty TNHH Du lịch Á Châu',
    });
  });

  it('falls back to authenticated session organizationName when branding API fails', async () => {
    const brand = await resolvePdfOrganizationBrand({
      fetchBranding: jest.fn().mockRejectedValue(new Error('Offline')),
      getFallbackOrganizationName: () => 'Session Travel Co.',
    });

    expect(brand).toEqual({
      organizationName: 'Session Travel Co.',
    });
  });

  it('renders an empty spacer and never hardcoded SKYLUX when neither logo nor name exists', () => {
    const cell = buildPdfBrandHeaderCell(
      { organizationName: '' },
      { width: 125, fit: [115, 40] },
    );
    expect(cell).toEqual({ text: '', width: 125 });
    expect(JSON.stringify(cell)).not.toContain('SKYLUX');
  });

  it('validates PNG/JPEG data URLs strictly and rejects corrupt or unsafe URLs', async () => {
    await expect(loadCustomLogoDataUrl(VALID_PNG_DATA_URL)).resolves.toBe(
      VALID_PNG_DATA_URL,
    );
    await expect(loadCustomLogoDataUrl(VALID_JPEG_DATA_URL)).resolves.toBe(
      VALID_JPEG_DATA_URL,
    );

    // Corrupt / empty / spoofed data URLs
    await expect(loadCustomLogoDataUrl('   ')).rejects.toThrow();
    await expect(loadCustomLogoDataUrl('data:image/png;base64,')).rejects.toThrow();
    await expect(
      loadCustomLogoDataUrl('data:image/png;base64,not-valid-png-magic-bytes'),
    ).rejects.toThrow();
    await expect(
      loadCustomLogoDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='),
    ).rejects.toThrow();

    // Unsafe URL schemes
    await expect(loadCustomLogoDataUrl('javascript:alert(1)')).rejects.toThrow();
    await expect(loadCustomLogoDataUrl('http://insecure.example/logo.png')).rejects.toThrow();
    await expect(loadCustomLogoDataUrl('//protocol-relative.example/logo.png')).rejects.toThrow();
  });

  it('fetches safe HTTPS custom logos with credentials omitted and rejects non-PNG/JPEG MIME', async () => {
    const pngBytes = Buffer.from(
      VALID_PNG_DATA_URL.split(',')[1],
      'base64',
    );
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      blob: async () => new Blob([pngBytes], { type: 'image/png' }),
    }) as unknown as typeof fetch;

    const loaded = await loadCustomLogoDataUrl('https://cdn.example.com/logo.png');
    expect(loaded).toBe(VALID_PNG_DATA_URL);
    expect(global.fetch).toHaveBeenCalledWith(
      'https://cdn.example.com/logo.png',
      expect.objectContaining({
        cache: 'no-store',
        credentials: 'omit',
      }),
    );

    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      blob: async () => new Blob(['<svg/>'], { type: 'image/svg+xml' }),
    }) as unknown as typeof fetch;

    await expect(
      loadCustomLogoDataUrl('https://cdn.example.com/logo.svg'),
    ).rejects.toThrow();
  });

  it('retries PDF rendering with organization name if pdfMake rejects the logo image', async () => {
    const expectedBlob = new Blob(['%PDF-1.3'], { type: 'application/pdf' });
    const createBlob = jest
      .fn()
      .mockRejectedValueOnce(new Error('Invalid image encoding'))
      .mockResolvedValueOnce(expectedBlob);
    const buildDoc = jest.fn((brand) => ({ brand }));

    const blob = await renderBrandedPdfBlob(buildDoc, {
      resolveBrand: async () => ({
        logoDataUrl: VALID_PNG_DATA_URL,
        organizationName: 'Công ty TNHH Du lịch Á Châu',
      }),
      createBlob,
    });

    expect(blob).toBe(expectedBlob);
    expect(buildDoc).toHaveBeenNthCalledWith(1, {
      logoDataUrl: VALID_PNG_DATA_URL,
      organizationName: 'Công ty TNHH Du lịch Á Châu',
    });
    expect(buildDoc).toHaveBeenNthCalledWith(2, {
      organizationName: 'Công ty TNHH Du lịch Á Châu',
    });
  });

  it('syncs /reports PDF header to use custom logo or organization name without hardcoded SKYLUX', () => {
    const withLogo = JSON.stringify(
      buildReportPdf('revenue', [], '2026-01-01', '2026-12-31', {
        logoDataUrl: VALID_PNG_DATA_URL,
        organizationName: 'Công ty ABC',
      }),
    );
    expect(withLogo).toContain(VALID_PNG_DATA_URL);
    expect(withLogo).not.toContain('SKYLUX');

    const withOrgName = JSON.stringify(
      buildReportPdf('revenue', [], '2026-01-01', '2026-12-31', {
        organizationName: 'Công ty TNHH Du lịch Á Châu',
      }),
    );
    expect(withOrgName).toContain('Công ty TNHH Du lịch Á Châu');
    expect(withOrgName).not.toContain('SKYLUX');
  });

  it('builds /reports Excel via shared styled workbook engine with date formatting, multi-currency totals, and formula sanitization', async () => {
    const blob = buildReportExcel(
      'revenue',
      [
        {
          dossierCode: 'DOS-001',
          customerName: '=CMD|calc',
          salesUserName: 'Nguyễn Thu Hà',
          approvedAt: '2026-12-08T10:00:00Z',
          revenueNet: 100_000_000,
          costNet: 80_000_000,
          profit: 20_000_000,
          customerOutstanding: 10_000_000,
          currency: 'VND',
        },
        {
          dossierCode: 'DOS-002',
          customerName: 'Global Corp',
          salesUserName: 'Phan Thị Thu',
          approvedAt: '2026-12-10T10:00:00Z',
          revenueNet: 5_000,
          costNet: 4_000,
          profit: 1_000,
          customerOutstanding: 0,
          currency: 'USD',
        },
      ],
      '2026-12-01',
      '2026-12-31',
    );

    const buffer =
      typeof blob.arrayBuffer === 'function'
        ? new Uint8Array(await blob.arrayBuffer())
        : await new Promise<Uint8Array>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
            reader.onerror = () => reject(reader.error);
            reader.readAsArrayBuffer(blob);
          });

    const wb = XLSX.read(buffer, { type: 'array' });
    expect(wb.SheetNames).toEqual(['Báo cáo']);
    const sheet = wb.Sheets['Báo cáo'];
    expect(sheet['!autofilter']?.ref).toBe('A4:I6');

    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
    expect(rows.flat()).toContain("'=CMD|calc");
    expect(rows.flat()).toContain('TỔNG (VND)');
    expect(rows.flat()).toContain('TỔNG (USD)');
  });
});
