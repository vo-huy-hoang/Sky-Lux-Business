import * as XLSX from 'xlsx';
import { TextDecoder, TextEncoder } from 'util';
import { buildDossierExcel } from '@/lib/dossier-excel';
import type { EstimateItem } from '@/types/estimate';

const readBlob = (blob: Blob): Promise<ArrayBuffer> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as ArrayBuffer);
  reader.onerror = () => reject(reader.error);
  reader.readAsArrayBuffer(blob);
});

beforeAll(() => Object.assign(globalThis, { TextDecoder, TextEncoder }));

describe('dossier Excel export', () => {
  it('exports current dossier data and detailed revenue and supplier costs', async () => {
    const blob = buildDossierExcel({
      code: 'HS-1', name: 'Tour Đà Nẵng', startDate: '2026-12-03',
      customer: { id: 'c1', code: 'KH1', displayName: 'Võ Huy Hoàng' },
    }, {
      versionNo: 2, currency: 'VND', totalRevenue: 1000, totalCost: 400, totalProfit: 600,
      revenueLines: [{ description: 'Người lớn', quantity: 2, multiplier: 1, unitPrice: 500, vatRate: 0, netAmount: 1000, grossAmount: 1000 }],
      costLines: [{ description: 'Khách sạn', supplier: { name: 'Khách sạn A' }, quantity: 1, multiplier: 1, unitPrice: 400, vatRate: 0, netAmount: 400, grossAmount: 400 }],
    } as EstimateItem);
    const bytes = await readBlob(blob);
    const book = XLSX.read(bytes, { type: 'array', cellStyles: true });
    expect(book.SheetNames).toEqual(['Thông tin hồ sơ', 'Doanh thu', 'Chi phí']);
    const info = XLSX.utils.sheet_to_json(book.Sheets['Thông tin hồ sơ'], { header: 1 });
    expect(info).toContainEqual(['Tên khách hàng', 'Võ Huy Hoàng']);
    expect(info).toContainEqual(['Ngày bắt đầu', '03/12/2026']);
    expect(book.Sheets['Chi phí'].C5.v).toBe('Khách sạn A');
    expect(book.Sheets['Doanh thu'].I6.v).toBe(1000);
    const archive = XLSX.CFB.read(new Uint8Array(bytes), { type: 'array' });
    const sheetIndex = archive.FullPaths.findIndex((path: string) => path.endsWith('/xl/worksheets/sheet2.xml'));
    const sheetXml = new TextDecoder().decode(archive.FileIndex[sheetIndex].content);
    expect(sheetXml).toContain('showGridLines="0"');
    expect(sheetXml).toContain('state="frozen"');
    expect(sheetXml).toMatch(/<c r="A1"[^>]* s="1"/);
    expect(sheetXml).toMatch(/<c r="H6"[^>]* s="12"/);
    const parser = new DOMParser();
    expect(parser.parseFromString(sheetXml, 'application/xml').querySelector('parsererror')).toBeNull();
    const stylesIndex = archive.FullPaths.findIndex((path: string) => path.endsWith('/xl/styles.xml'));
    const stylesXml = new TextDecoder().decode(archive.FileIndex[stylesIndex].content);
    expect(parser.parseFromString(stylesXml, 'application/xml').querySelector('parsererror')).toBeNull();
    expect(stylesXml).toContain('FF064C3B');
  });

  it('exports dossier information even without an imported file or estimate', async () => {
    const blob = buildDossierExcel({ code: 'HS-2', name: 'Tour Huế' });
    const book = XLSX.read(await readBlob(blob), { type: 'array' });
    expect(book.Sheets['Thông tin hồ sơ'].B5.v).toBe('HS-2');
  });
});
