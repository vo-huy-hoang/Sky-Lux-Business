import { TextDecoder, TextEncoder } from 'util';
import * as XLSX from 'xlsx';
import {
  buildRevenueOverviewExcel,
  buildRevenueOverviewPdf,
  sanitizeSpreadsheetText,
  type RevenueOverviewExportData,
} from '@/lib/revenue-overview-export';

if (typeof globalThis.TextDecoder === 'undefined') {
  Object.assign(globalThis, { TextDecoder, TextEncoder });
}

const sampleData: RevenueOverviewExportData = {
  periodMonth: '2026-12',
  year: 2026,
  kpis: {
    monthRevenue: 503_257_882,
    quarterRevenue: 650_000_000,
    monthCost: 501_998_136,
    monthProfit: 1_259_746,
    profitMarginPercent: 0.25,
    avgDossierClosingDays: 2.7,
  },
  monthlyTrend: [
    {
      monthKey: '2026-11',
      label: 'T11',
      totalRevenue: 100_000_000,
      totalCost: 80_000_000,
      totalProfit: 20_000_000,
      approvedDossiers: 4,
    },
    {
      monthKey: '2026-12',
      label: 'T12',
      totalRevenue: 503_257_882,
      totalCost: 501_998_136,
      totalProfit: 1_259_746,
      approvedDossiers: 12,
    },
  ],
  salesSummary: [
    {
      salesUserId: 'sales-1',
      salesUserName: 'Đào Thị Sự',
      employeeCode: 'NV02',
      totalDossiers: 8,
      approvedDossiers: 6,
      completedDossiers: 5,
      completionRate: 75,
      totalRevenue: 62_550_000,
      totalCost: 57_908_056,
      totalProfit: 4_641_944,
    },
    {
      salesUserId: 'sales-2',
      salesUserName: 'Phan Thị Thu',
      employeeCode: 'NV01',
      totalDossiers: 10,
      approvedDossiers: 9,
      completedDossiers: 8,
      completionRate: 90,
      totalRevenue: 147_235_185,
      totalCost: 130_000_000,
      totalProfit: 17_235_185,
    },
  ],
  revenueByMarketType: [
    { name: 'NỘI ĐỊA', amount: 346_964_364 },
    { name: 'INBOUND', amount: 140_092_593 },
  ],
  revenueByBusinessLine: [
    { name: 'MICE', amount: 300_000_000 },
    { name: 'Tour đoàn', amount: 203_257_882 },
  ],
  vipCustomers: [
    { customerName: '=SUM(A1:A2)', spend: 225_000_000 },
    { customerName: 'Võ Huy Hoàng', spend: 135_000_000 },
  ],
  supplierBreakdown: [
    {
      supplierId: 'sup-1',
      supplierCode: 'NCC-001',
      supplierName: 'Duy Hải Event',
      amount: 130_000_000,
      grossAmount: 143_000_000,
      dossierCount: 2,
      sharePercentage: 42.5,
    },
  ],
  supplierSpendSummary: {
    items: [
      {
        supplierId: 'sup-1',
        supplierCode: 'NCC-001',
        supplierName: 'Duy Hải Event',
        amount: 130_000_000,
        grossAmount: 143_000_000,
        dossierCount: 2,
        sharePercentage: 42.5,
      },
    ],
    totalSpend: 200_000_000,
    otherSuppliersSpend: 70_000_000,
    otherSuppliersCount: 3,
    totalSupplierCount: 4,
  },
  exportedAt: new Date('2026-12-30T02:00:00Z'),
};

async function readBlobAsUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

describe('revenue-overview-export', () => {
  it('sanitizes formula-like spreadsheet prefixes including leading whitespace and newlines', () => {
    expect(sanitizeSpreadsheetText('=CMD|calc')).toBe("'=CMD|calc");
    expect(sanitizeSpreadsheetText('  =CMD|calc')).toBe("'  =CMD|calc");
    expect(sanitizeSpreadsheetText('\n=SUM(A1)')).toBe("'\n=SUM(A1)");
    expect(sanitizeSpreadsheetText('+123')).toBe("'+123");
    expect(sanitizeSpreadsheetText('-999')).toBe("'-999");
    expect(sanitizeSpreadsheetText('@SUM(1,2)')).toBe("'@SUM(1,2)");
    expect(sanitizeSpreadsheetText('Công ty SkyLux')).toBe('Công ty SkyLux');
  });

  it('builds a styled 5-sheet Excel workbook matching /revenue analytics', async () => {
    const blob = buildRevenueOverviewExcel(sampleData);
    expect(blob.type).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );

    const bytes = await readBlobAsUint8Array(blob);
    const workbook = XLSX.read(bytes, { type: 'array' });

    expect(workbook.SheetNames).toEqual([
      'Tổng quan',
      'Theo tháng',
      'Cơ cấu doanh thu',
      'Theo Sales',
      'Khách hàng & NCC',
    ]);

    const overviewRows = XLSX.utils.sheet_to_json<unknown[]>(
      workbook.Sheets['Tổng quan'],
      { header: 1 },
    );
    expect(overviewRows.flat()).toContain('BÁO CÁO PHÂN TÍCH DOANH THU & CHI PHÍ');
    expect(overviewRows.flat()).toContain(503_257_882);
    expect(overviewRows.flat()).toContain(650_000_000);
    expect(overviewRows.flat()).toContain(2.7);

    const trendRows = XLSX.utils.sheet_to_json<unknown[]>(
      workbook.Sheets['Theo tháng'],
      { header: 1 },
    );
    expect(trendRows.flat()).toContain('TỔNG NĂM 2026');
    expect(trendRows.flat()).toContain(603_257_882);

    const salesRows = XLSX.utils.sheet_to_json<unknown[]>(
      workbook.Sheets['Theo Sales'],
      { header: 1 },
    );
    // Phan Thị Thu (147M) must rank above Đào Thị Sự (62.5M)
    const phanIdx = salesRows.findIndex((r) => r.includes('Phan Thị Thu'));
    const daoIdx = salesRows.findIndex((r) => r.includes('Đào Thị Sự'));
    expect(phanIdx).toBeGreaterThan(-1);
    expect(daoIdx).toBeGreaterThan(phanIdx);

    const partnerRows = XLSX.utils.sheet_to_json<unknown[]>(
      workbook.Sheets['Khách hàng & NCC'],
      { header: 1 },
    );
    expect(partnerRows.flat()).toContain("'=SUM(A1:A2)");
    expect(partnerRows.flat()).toContain('Nhà cung cấp khác (3 NCC)');
    const supplierTotalRow = partnerRows.find((r) => r.includes('TỔNG CHI PHÍ NCC'));
    expect(supplierTotalRow).toBeDefined();
    // Dossier count cell on supplier total row stays blank (avoids double-counting shared dossiers)
    expect(supplierTotalRow?.[2]).toBe('');
    expect(supplierTotalRow?.[3]).toBe(200_000_000);
  });

  it('builds a clean empty-state Excel workbook without errors', async () => {
    const blob = buildRevenueOverviewExcel({
      periodMonth: '2026-01',
      year: 2026,
      kpis: {
        monthRevenue: 0,
        quarterRevenue: 0,
        monthCost: 0,
        monthProfit: 0,
        profitMarginPercent: 0,
        avgDossierClosingDays: 0,
      },
      monthlyTrend: [],
      salesSummary: [],
      revenueByMarketType: [],
      revenueByBusinessLine: [],
      vipCustomers: [],
      supplierBreakdown: [],
      exportedAt: new Date('2026-01-15T02:00:00Z'),
    });
    const bytes = await readBlobAsUint8Array(blob);
    const workbook = XLSX.read(bytes, { type: 'array' });
    const trendRows = XLSX.utils.sheet_to_json<unknown[]>(
      workbook.Sheets['Theo tháng'],
      { header: 1 },
    );
    expect(trendRows.flat()).toContain('Chưa có dữ liệu trong kỳ');
  });

  it('builds a complete Vietnamese PDF definition with custom logo or organization name fallback', () => {
    const docWithLogo = buildRevenueOverviewPdf(sampleData, {
      logoDataUrl: 'data:image/png;base64,abc',
      organizationName: 'Sky-Lux Travel Corporation',
    });
    const serialized = JSON.stringify(docWithLogo);

    expect(docWithLogo.defaultStyle.font).toBe('Roboto');
    expect(serialized).toContain('data:image/png;base64,abc');
    expect(serialized).toContain('BÁO CÁO PHÂN TÍCH DOANH THU & CHI PHÍ');
    expect(serialized).toContain('Tháng 12/2026');
    expect(serialized).toContain('Số liệu tích lũy toàn hệ thống');
    expect(serialized).toContain('NỘI ĐỊA');
    expect(serialized).toContain('MICE');
    expect(serialized).toContain('Phan Thị Thu');
    expect(serialized).toContain('Duy Hải Event');
    expect(serialized).toContain('Nhà cung cấp khác (3 NCC)');

    const emptyDoc = buildRevenueOverviewPdf(
      {
        periodMonth: '2026-01',
        year: 2026,
        kpis: {
          monthRevenue: 0,
          quarterRevenue: 0,
          monthCost: 0,
          monthProfit: 0,
          profitMarginPercent: 0,
          avgDossierClosingDays: 0,
        },
        monthlyTrend: [],
        salesSummary: [],
        revenueByMarketType: [],
        revenueByBusinessLine: [],
        vipCustomers: [],
        supplierBreakdown: [],
        exportedAt: new Date('2026-01-15T02:00:00Z'),
      },
      { organizationName: 'Công ty TNHH Du lịch Á Châu' },
    );
    const emptySerialized = JSON.stringify(emptyDoc);
    expect(emptySerialized).toContain('Công ty TNHH Du lịch Á Châu');
    expect(emptySerialized).not.toContain('SKYLUX');
    expect(emptySerialized).toContain('Chưa có dữ liệu trong kỳ');
    expect(emptySerialized).toContain('Chưa có dữ liệu xu hướng năm');
  });
});
