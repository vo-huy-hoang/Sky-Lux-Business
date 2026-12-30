import type {
  CeoDashboardData,
  CeoMonthlyTrendItem,
  OperatorSalesSummaryItem,
  SupplierSpendSummary,
} from '@/types/dashboard';
import {
  buildPdfBrandHeaderCell,
  buildPdfFooter,
  formatExportedAtVi,
  PDF_TABLE_LAYOUT,
  type PdfOrganizationBrand,
} from '@/lib/pdf-organization-brand';
import {
  buildStyledExcelWorkbook,
  safeNumber,
  sanitizeSpreadsheetText,
  shareRatio,
  toExcelTableRows,
  type ExcelSheetSpec,
} from '@/lib/styled-excel-workbook';

export { sanitizeSpreadsheetText };

export interface RevenueBreakdownEntry {
  name: string;
  amount: number;
}

export interface RevenueOverviewExportData {
  /** Period in YYYY-MM format (e.g. "2026-12") */
  periodMonth: string;
  year: number;
  kpis: {
    monthRevenue: number;
    quarterRevenue: number;
    monthCost: number;
    monthProfit: number;
    profitMarginPercent: number;
    avgDossierClosingDays: number;
  };
  monthlyTrend: CeoMonthlyTrendItem[];
  salesSummary: OperatorSalesSummaryItem[];
  revenueByMarketType: RevenueBreakdownEntry[];
  revenueByBusinessLine: RevenueBreakdownEntry[];
  vipCustomers: CeoDashboardData['vipCustomers'];
  supplierBreakdown: CeoDashboardData['supplierBreakdown'];
  supplierSpendSummary?: SupplierSpendSummary;
  totalSupplierSpend?: number;
  otherSuppliersSpend?: number;
  otherSuppliersCount?: number;
  exportedAt?: Date;
}

const PDF_KPI_GRID_LAYOUT = {
  hLineWidth: () => 0.6,
  vLineWidth: () => 0.6,
  hLineColor: () => '#d7e4dd',
  vLineColor: () => '#d7e4dd',
  paddingLeft: () => 6,
  paddingRight: () => 6,
  paddingTop: () => 6,
  paddingBottom: () => 6,
};

function formatPeriodMonthLabel(periodMonth: string): string {
  const parts = periodMonth.split('-');
  if (parts.length === 2 && parts[0].length === 4 && parts[1].length === 2) {
    return `Tháng ${parts[1]}/${parts[0]}`;
  }
  return periodMonth;
}

function formatMoneyVnd(value: number): string {
  return `${Math.round(safeNumber(value)).toLocaleString('vi-VN')} đ`;
}

function formatIntegerCount(value: number): string {
  return Math.round(safeNumber(value)).toLocaleString('vi-VN');
}

function formatPercentRatio(ratio: number): string {
  return `${(safeNumber(ratio) * 100).toFixed(1)}%`;
}

function buildSortedBreakdown(entries: RevenueBreakdownEntry[]) {
  const sorted = [...entries]
    .map((entry) => ({ name: entry.name, amount: safeNumber(entry.amount) }))
    .sort((a, b) => b.amount - a.amount);
  const total = sorted.reduce((sum, item) => sum + item.amount, 0);
  return {
    items: sorted.map((item) => ({
      ...item,
      share: shareRatio(item.amount, total),
    })),
    total,
  };
}

function prepareRevenueOverviewModel(input: RevenueOverviewExportData) {
  const periodLabel = formatPeriodMonthLabel(input.periodMonth);
  const exportedAt = formatExportedAtVi(input.exportedAt ?? new Date());

  const trendItems = input.monthlyTrend.map((item) => {
    const rev = safeNumber(item.totalRevenue);
    const cost = safeNumber(item.totalCost);
    const profit = safeNumber(item.totalProfit);
    return {
      label: item.label || item.monthKey,
      approvedDossiers: safeNumber(item.approvedDossiers),
      totalRevenue: rev,
      totalCost: cost,
      totalProfit: profit,
      margin: shareRatio(profit, rev),
    };
  });
  const trendTotals = trendItems.reduce(
    (acc, row) => ({
      approvedDossiers: acc.approvedDossiers + row.approvedDossiers,
      totalRevenue: acc.totalRevenue + row.totalRevenue,
      totalCost: acc.totalCost + row.totalCost,
      totalProfit: acc.totalProfit + row.totalProfit,
    }),
    { approvedDossiers: 0, totalRevenue: 0, totalCost: 0, totalProfit: 0 },
  );

  const marketBreakdown = buildSortedBreakdown(input.revenueByMarketType);
  const businessLineBreakdown = buildSortedBreakdown(input.revenueByBusinessLine);

  const salesItems = [...input.salesSummary]
    .sort((a, b) => safeNumber(b.totalRevenue) - safeNumber(a.totalRevenue))
    .map((item, idx) => ({
      rank: idx + 1,
      salesUserName: item.salesUserName || '—',
      employeeCode: item.employeeCode || '—',
      totalDossiers: safeNumber(item.totalDossiers),
      approvedDossiers: safeNumber(item.approvedDossiers),
      completionRate: safeNumber(item.completionRate) / 100,
      totalRevenue: safeNumber(item.totalRevenue),
      totalCost: safeNumber(item.totalCost),
      totalProfit: safeNumber(item.totalProfit),
    }));
  const salesTotals = salesItems.reduce(
    (acc, row) => ({
      totalDossiers: acc.totalDossiers + row.totalDossiers,
      approvedDossiers: acc.approvedDossiers + row.approvedDossiers,
      totalRevenue: acc.totalRevenue + row.totalRevenue,
      totalCost: acc.totalCost + row.totalCost,
      totalProfit: acc.totalProfit + row.totalProfit,
    }),
    { totalDossiers: 0, approvedDossiers: 0, totalRevenue: 0, totalCost: 0, totalProfit: 0 },
  );

  const sortedCustomers = [...input.vipCustomers]
    .map((c) => ({ customerName: c.customerName || '—', spend: safeNumber(c.spend) }))
    .sort((a, b) => b.spend - a.spend);
  const customerTotalSpend = sortedCustomers.reduce((sum, c) => sum + c.spend, 0);
  const customerBase = safeNumber(input.kpis.monthRevenue) || customerTotalSpend;
  const customers = {
    items: sortedCustomers.map((c, idx) => ({
      rank: idx + 1,
      customerName: c.customerName,
      spend: c.spend,
      share: shareRatio(c.spend, customerBase),
    })),
    totalSpend: customerTotalSpend,
    totalShare: shareRatio(customerTotalSpend, customerBase),
  };

  const summary = input.supplierSpendSummary;
  const sourceSuppliers = summary?.items?.length ? summary.items : input.supplierBreakdown;
  const sortedSuppliers = [...sourceSuppliers]
    .map((item) => ({
      supplierCode: item.supplierCode || '—',
      supplierName: item.supplierName || '—',
      dossierCount: safeNumber(item.dossierCount),
      amount: safeNumber(item.amount),
      sharePercentage:
        item.sharePercentage !== undefined ? safeNumber(item.sharePercentage) : undefined,
    }))
    .sort((a, b) => b.amount - a.amount);
  const itemsSpend = sortedSuppliers.reduce((sum, item) => sum + item.amount, 0);
  const otherSuppliersSpend = safeNumber(
    summary?.otherSuppliersSpend ?? input.otherSuppliersSpend,
  );
  const otherSuppliersCount = safeNumber(
    summary?.otherSuppliersCount ?? input.otherSuppliersCount,
  );
  const explicitTotalSpend = summary?.totalSpend ?? input.totalSupplierSpend;
  const supplierTotalSpend =
    explicitTotalSpend !== undefined
      ? safeNumber(explicitTotalSpend)
      : itemsSpend + otherSuppliersSpend;

  const supplierItems: Array<{
    supplierCode: string;
    supplierName: string;
    dossierCount: number | '';
    amount: number;
    share: number;
  }> = sortedSuppliers.map((item) => ({
    supplierCode: item.supplierCode,
    supplierName: item.supplierName,
    dossierCount: item.dossierCount,
    amount: item.amount,
    share:
      item.sharePercentage !== undefined
        ? item.sharePercentage / 100
        : shareRatio(item.amount, supplierTotalSpend),
  }));

  if (otherSuppliersCount > 0 || otherSuppliersSpend > 0) {
    supplierItems.push({
      supplierCode: 'KHÁC',
      supplierName:
        otherSuppliersCount > 0
          ? `Nhà cung cấp khác (${otherSuppliersCount} NCC)`
          : 'Các nhà cung cấp khác',
      dossierCount: '',
      amount: otherSuppliersSpend,
      share: shareRatio(otherSuppliersSpend, supplierTotalSpend),
    });
  }

  return {
    periodLabel,
    exportedAt,
    trend: { items: trendItems, totals: trendTotals },
    marketBreakdown,
    businessLineBreakdown,
    sales: { items: salesItems, totals: salesTotals },
    customers,
    suppliers: { items: supplierItems, totalSpend: supplierTotalSpend },
  };
}

export function buildRevenueOverviewExcel(input: RevenueOverviewExportData): Blob {
  const model = prepareRevenueOverviewModel(input);
  const baseSubtitle = `Kỳ báo cáo: ${model.periodLabel}  |  Đơn vị tiền tệ: VND  |  Ngày xuất: ${model.exportedAt}`;

  const specs: ExcelSheetSpec[] = [
    {
      name: 'Tổng quan',
      title: 'BÁO CÁO PHÂN TÍCH DOANH THU & CHI PHÍ',
      subtitle: baseSubtitle,
      tables: [
        {
          sectionTitle: `Chỉ số tài chính tổng hợp (${model.periodLabel})`,
          columns: [
            { key: 'metric', label: 'Chỉ tiêu', width: 32, kind: 'text' },
            { key: 'value', label: 'Giá trị', width: 22, kind: 'money' },
            { key: 'unit', label: 'Đơn vị', width: 12, kind: 'text' },
            { key: 'note', label: 'Ghi chú', width: 48, kind: 'text' },
          ],
          rows: [
            {
              values: {
                metric: 'Doanh thu tháng',
                value: safeNumber(input.kpis.monthRevenue),
                unit: 'VND',
                note: `Tổng doanh thu hồ sơ đã duyệt ${model.periodLabel}`,
              },
              cellKinds: ['text', 'money', 'text', 'text'],
            },
            {
              values: {
                metric: 'Doanh thu quý',
                value: safeNumber(input.kpis.quarterRevenue),
                unit: 'VND',
                note: 'Tổng doanh thu quý chứa kỳ báo cáo',
              },
              cellKinds: ['text', 'money', 'text', 'text'],
            },
            {
              values: {
                metric: 'Chi phí tháng',
                value: safeNumber(input.kpis.monthCost),
                unit: 'VND',
                note: 'Doanh thu tháng trừ lợi nhuận tháng',
              },
              cellKinds: ['text', 'money', 'text', 'text'],
            },
            {
              values: {
                metric: 'Lợi nhuận tháng',
                value: safeNumber(input.kpis.monthProfit),
                unit: 'VND',
                note: `Lợi nhuận gộp hồ sơ ${model.periodLabel}`,
              },
              cellKinds: ['text', 'money', 'text', 'text'],
            },
            {
              values: {
                metric: 'Tỷ suất lợi nhuận',
                value: safeNumber(input.kpis.profitMarginPercent) / 100,
                unit: '%',
                note: 'Lợi nhuận tháng / Doanh thu tháng',
              },
              cellKinds: ['text', 'percent', 'text', 'text'],
            },
            {
              values: {
                metric: 'Thời gian chốt HSYC trung bình',
                value: safeNumber(input.kpis.avgDossierClosingDays),
                unit: 'ngày',
                note: 'Thời gian xử lý bình quân hồ sơ hoàn thành (toàn hệ thống)',
              },
              cellKinds: ['text', 'decimal', 'text', 'text'],
            },
          ],
        },
      ],
    },
    {
      name: 'Theo tháng',
      title: `XU HƯỚNG DOANH THU & LỢI NHUẬN NĂM ${input.year}`,
      subtitle: baseSubtitle,
      tables: [
        {
          columns: [
            { key: 'label', label: 'Tháng', width: 16, kind: 'text' },
            { key: 'approvedDossiers', label: 'HS đã duyệt', width: 15, kind: 'count' },
            { key: 'totalRevenue', label: 'Doanh thu (đ)', width: 22, kind: 'money' },
            { key: 'totalCost', label: 'Chi phí (đ)', width: 22, kind: 'money' },
            { key: 'totalProfit', label: 'Lợi nhuận (đ)', width: 22, kind: 'money' },
            { key: 'margin', label: 'Tỷ suất LN (%)', width: 16, kind: 'percent' },
          ],
          rows: toExcelTableRows(model.trend.items),
          totalRow: model.trend.items.length
            ? {
                label: `TỔNG NĂM ${input.year}`,
                approvedDossiers: model.trend.totals.approvedDossiers,
                totalRevenue: model.trend.totals.totalRevenue,
                totalCost: model.trend.totals.totalCost,
                totalProfit: model.trend.totals.totalProfit,
                margin: shareRatio(
                  model.trend.totals.totalProfit,
                  model.trend.totals.totalRevenue,
                ),
              }
            : undefined,
        },
      ],
    },
    {
      name: 'Cơ cấu doanh thu',
      title: `CƠ CẤU DOANH THU (${model.periodLabel.toUpperCase()})`,
      subtitle: baseSubtitle,
      tables: [
        {
          sectionTitle: '1. Cơ cấu doanh thu theo Loại hình',
          columns: [
            { key: 'name', label: 'Loại hình', width: 34, kind: 'text' },
            { key: 'amount', label: 'Doanh thu (đ)', width: 24, kind: 'money' },
            { key: 'share', label: 'Tỷ trọng (%)', width: 16, kind: 'percent' },
          ],
          rows: toExcelTableRows(model.marketBreakdown.items),
          totalRow: model.marketBreakdown.items.length
            ? {
                name: 'TỔNG CỘNG',
                amount: model.marketBreakdown.total,
                share: model.marketBreakdown.total > 0 ? 1 : 0,
              }
            : undefined,
        },
        {
          sectionTitle: '2. Cơ cấu doanh thu theo Mảng kinh doanh',
          columns: [
            { key: 'name', label: 'Mảng kinh doanh', width: 34, kind: 'text' },
            { key: 'amount', label: 'Doanh thu (đ)', width: 24, kind: 'money' },
            { key: 'share', label: 'Tỷ trọng (%)', width: 16, kind: 'percent' },
          ],
          rows: toExcelTableRows(model.businessLineBreakdown.items),
          totalRow: model.businessLineBreakdown.items.length
            ? {
                name: 'TỔNG CỘNG',
                amount: model.businessLineBreakdown.total,
                share: model.businessLineBreakdown.total > 0 ? 1 : 0,
              }
            : undefined,
        },
      ],
    },
    {
      name: 'Theo Sales',
      title: 'DOANH THU THEO NHÂN VIÊN SALES (TÍCH LŨY)',
      subtitle: `Phạm vi: Dữ liệu tích lũy toàn hệ thống theo biểu đồ trên trang  |  Ngày xuất: ${model.exportedAt}`,
      tables: [
        {
          columns: [
            { key: 'rank', label: 'Hạng', width: 8, kind: 'count' },
            { key: 'salesUserName', label: 'Nhân viên Sales', width: 28, kind: 'text' },
            { key: 'employeeCode', label: 'Mã NV', width: 14, kind: 'text' },
            { key: 'totalDossiers', label: 'Tổng HS', width: 12, kind: 'count' },
            { key: 'approvedDossiers', label: 'HS duyệt', width: 12, kind: 'count' },
            { key: 'completionRate', label: 'Tỷ lệ hoàn tất', width: 15, kind: 'percent' },
            { key: 'totalRevenue', label: 'Doanh thu (đ)', width: 22, kind: 'money' },
            { key: 'totalCost', label: 'Chi phí (đ)', width: 22, kind: 'money' },
            { key: 'totalProfit', label: 'Lợi nhuận (đ)', width: 22, kind: 'money' },
          ],
          rows: toExcelTableRows(model.sales.items),
          totalRow: model.sales.items.length
            ? {
                rank: '',
                salesUserName: 'TỔNG CỘNG',
                employeeCode: '',
                totalDossiers: model.sales.totals.totalDossiers,
                approvedDossiers: model.sales.totals.approvedDossiers,
                completionRate: shareRatio(
                  model.sales.totals.approvedDossiers,
                  model.sales.totals.totalDossiers,
                ),
                totalRevenue: model.sales.totals.totalRevenue,
                totalCost: model.sales.totals.totalCost,
                totalProfit: model.sales.totals.totalProfit,
              }
            : undefined,
        },
      ],
    },
    {
      name: 'Khách hàng & NCC',
      title: `TOP KHÁCH HÀNG & CHI PHÍ NHÀ CUNG CẤP (${model.periodLabel.toUpperCase()})`,
      subtitle: baseSubtitle,
      tables: [
        {
          sectionTitle: '1. Top Khách hàng trong kỳ',
          columns: [
            { key: 'rank', label: 'Hạng', width: 10, kind: 'count' },
            { key: 'customerName', label: 'Khách hàng', width: 34, kind: 'text' },
            { key: 'spend', label: 'Chi tiêu (đ)', width: 24, kind: 'money' },
            { key: 'share', label: 'Tỷ trọng DT (%)', width: 18, kind: 'percent' },
          ],
          rows: toExcelTableRows(model.customers.items),
          totalRow: model.customers.items.length
            ? {
                rank: '',
                customerName: 'TỔNG TOP KHÁCH HÀNG',
                spend: model.customers.totalSpend,
                share: model.customers.totalShare,
              }
            : undefined,
        },
        {
          sectionTitle: '2. Chi phí Nhà cung cấp trong kỳ',
          columns: [
            { key: 'supplierCode', label: 'Mã NCC', width: 22, kind: 'text' },
            { key: 'supplierName', label: 'Nhà cung cấp', width: 34, kind: 'text' },
            { key: 'dossierCount', label: 'Số hồ sơ', width: 12, kind: 'count' },
            { key: 'amount', label: 'Chi phí thuần (đ)', width: 24, kind: 'money' },
            { key: 'share', label: 'Tỷ trọng (%)', width: 16, kind: 'percent' },
          ],
          rows: toExcelTableRows(model.suppliers.items),
          totalRow: model.suppliers.items.length
            ? {
                supplierCode: '',
                supplierName: 'TỔNG CHI PHÍ NCC',
                dossierCount: '',
                amount: model.suppliers.totalSpend,
                share: model.suppliers.totalSpend > 0 ? 1 : 0,
              }
            : undefined,
        },
      ],
    },
  ];

  return buildStyledExcelWorkbook(specs);
}

function pdfSectionHeading(text: string, note?: string) {
  return {
    margin: [0, 12, 0, 5],
    stack: [
      { text, bold: true, fontSize: 10.5, color: '#075d49' },
      ...(note ? [{ text: note, fontSize: 7.5, color: '#64748b', margin: [0, 1, 0, 0] }] : []),
    ],
  };
}

function pdfKpiCard(label: string, value: string, accent = '#0f172a') {
  return {
    fillColor: '#f6faf8',
    margin: [2, 2, 2, 2],
    stack: [
      { text: label, fontSize: 7.5, color: '#52635b' },
      { text: value, fontSize: 11, bold: true, color: accent, margin: [0, 3, 0, 0] },
    ],
  };
}

function buildPdfTable(params: {
  widths: Array<number | '*'>;
  headers: Array<{ label: string; align?: 'left' | 'right' }>;
  rows: string[][];
  totalRow?: string[];
  emptyMessage: string;
}) {
  if (!params.rows.length) {
    return { text: params.emptyMessage, italics: true, fontSize: 8.5, color: '#64748b' };
  }
  const alignments = params.headers.map((h) => h.align ?? 'left');
  return {
    table: {
      headerRows: 1,
      dontBreakRows: true,
      widths: params.widths,
      body: [
        params.headers.map((h) => ({
          text: h.label,
          bold: true,
          color: '#ffffff',
          fillColor: '#075d49',
          alignment: h.align ?? 'left',
        })),
        ...params.rows.map((cells, idx) => {
          const fillColor = idx % 2 ? '#f0f6f3' : '#ffffff';
          return cells.map((text, colIdx) => ({
            text,
            alignment: alignments[colIdx],
            fillColor,
          }));
        }),
        ...(params.totalRow
          ? [
              params.totalRow.map((text, colIdx) => ({
                text,
                bold: true,
                alignment: alignments[colIdx],
                fillColor: '#fff2d9',
              })),
            ]
          : []),
      ],
    },
    layout: PDF_TABLE_LAYOUT,
  };
}

function pdfBreakdownBlock(
  title: string,
  breakdown: { items: Array<{ name: string; amount: number; share: number }>; total: number },
) {
  return {
    stack: [
      { text: title, bold: true, fontSize: 9, color: '#20352e', margin: [0, 0, 0, 4] },
      buildPdfTable({
        widths: ['*', 78, 40],
        headers: [
          { label: 'Phân loại', align: 'left' },
          { label: 'Doanh thu', align: 'right' },
          { label: 'Tỷ trọng', align: 'right' },
        ],
        rows: breakdown.items.map((item) => [
          item.name,
          formatMoneyVnd(item.amount),
          formatPercentRatio(item.share),
        ]),
        totalRow: breakdown.items.length
          ? ['TỔNG CỘNG', formatMoneyVnd(breakdown.total), breakdown.total > 0 ? '100.0%' : '0.0%']
          : undefined,
        emptyMessage: 'Chưa có dữ liệu trong kỳ',
      }),
    ],
  };
}

export function buildRevenueOverviewPdf(
  input: RevenueOverviewExportData,
  brand?: PdfOrganizationBrand,
) {
  const model = prepareRevenueOverviewModel(input);

  return {
    info: { title: `BÁO CÁO PHÂN TÍCH DOANH THU & CHI PHÍ - ${model.periodLabel}` },
    pageSize: 'A4',
    pageOrientation: 'portrait',
    pageMargins: [28, 28, 28, 36],
    defaultStyle: { font: 'Roboto', fontSize: 8.5, color: '#20352e' },
    content: [
      {
        columns: [
          buildPdfBrandHeaderCell(brand, { width: 125, fit: [115, 40] }),
          {
            width: '*',
            stack: [
              {
                text: 'BÁO CÁO PHÂN TÍCH DOANH THU & CHI PHÍ',
                bold: true,
                fontSize: 13.5,
                color: '#075d49',
                alignment: 'center',
              },
              {
                text: `Kỳ báo cáo: ${model.periodLabel}  •  Đơn vị tiền tệ: VND`,
                fontSize: 9,
                color: '#52635b',
                alignment: 'center',
                margin: [0, 3, 0, 0],
              },
            ],
          },
          { text: '', width: 125 },
        ],
        margin: [0, 0, 0, 12],
      },
      pdfSectionHeading(`1. Tổng quan tài chính (${model.periodLabel})`),
      {
        table: {
          widths: ['*', '*', '*'],
          dontBreakRows: true,
          body: [
            [
              pdfKpiCard('Doanh thu tháng', formatMoneyVnd(input.kpis.monthRevenue), '#075d49'),
              pdfKpiCard('Doanh thu quý', formatMoneyVnd(input.kpis.quarterRevenue), '#075d49'),
              pdfKpiCard('Chi phí tháng', formatMoneyVnd(input.kpis.monthCost), '#b45309'),
            ],
            [
              pdfKpiCard('Lợi nhuận tháng', formatMoneyVnd(input.kpis.monthProfit), '#047857'),
              pdfKpiCard(
                'Tỷ suất lợi nhuận',
                `${safeNumber(input.kpis.profitMarginPercent).toFixed(1)}%`,
                '#075d49',
              ),
              pdfKpiCard(
                'Thời gian chốt HSYC',
                `${safeNumber(input.kpis.avgDossierClosingDays).toFixed(1)} ngày`,
                '#1e293b',
              ),
            ],
          ],
        },
        layout: PDF_KPI_GRID_LAYOUT,
      },
      pdfSectionHeading(`2. Xu hướng doanh thu & lợi nhuận năm ${input.year}`),
      buildPdfTable({
        widths: [52, 52, '*', '*', '*', 56],
        headers: [
          { label: 'Tháng', align: 'left' },
          { label: 'HS duyệt', align: 'right' },
          { label: 'Doanh thu', align: 'right' },
          { label: 'Chi phí', align: 'right' },
          { label: 'Lợi nhuận', align: 'right' },
          { label: 'Tỷ suất LN', align: 'right' },
        ],
        rows: model.trend.items.map((item) => [
          item.label,
          formatIntegerCount(item.approvedDossiers),
          formatMoneyVnd(item.totalRevenue),
          formatMoneyVnd(item.totalCost),
          formatMoneyVnd(item.totalProfit),
          formatPercentRatio(item.margin),
        ]),
        totalRow: model.trend.items.length
          ? [
              `TỔNG ${input.year}`,
              formatIntegerCount(model.trend.totals.approvedDossiers),
              formatMoneyVnd(model.trend.totals.totalRevenue),
              formatMoneyVnd(model.trend.totals.totalCost),
              formatMoneyVnd(model.trend.totals.totalProfit),
              formatPercentRatio(
                shareRatio(model.trend.totals.totalProfit, model.trend.totals.totalRevenue),
              ),
            ]
          : undefined,
        emptyMessage: 'Chưa có dữ liệu xu hướng năm',
      }),
      pdfSectionHeading(`3. Cơ cấu doanh thu (${model.periodLabel})`),
      {
        columns: [
          { width: '*', ...pdfBreakdownBlock('Theo loại hình', model.marketBreakdown) },
          { width: 10, text: '' },
          { width: '*', ...pdfBreakdownBlock('Theo mảng kinh doanh', model.businessLineBreakdown) },
        ],
      },
      pdfSectionHeading(
        '4. Doanh thu theo nhân viên Sales',
        'Số liệu tích lũy toàn hệ thống theo biểu đồ hiệu suất trên màn hình.',
      ),
      buildPdfTable({
        widths: [24, '*', 64, 90, 90, 90],
        headers: [
          { label: '#', align: 'left' },
          { label: 'Nhân viên Sales', align: 'left' },
          { label: 'HS duyệt / Tổng', align: 'right' },
          { label: 'Doanh thu', align: 'right' },
          { label: 'Chi phí', align: 'right' },
          { label: 'Lợi nhuận', align: 'right' },
        ],
        rows: model.sales.items.map((item) => [
          String(item.rank),
          item.salesUserName,
          `${formatIntegerCount(item.approvedDossiers)} / ${formatIntegerCount(item.totalDossiers)}`,
          formatMoneyVnd(item.totalRevenue),
          formatMoneyVnd(item.totalCost),
          formatMoneyVnd(item.totalProfit),
        ]),
        totalRow: model.sales.items.length
          ? [
              '',
              'TỔNG CỘNG',
              `${formatIntegerCount(model.sales.totals.approvedDossiers)} / ${formatIntegerCount(model.sales.totals.totalDossiers)}`,
              formatMoneyVnd(model.sales.totals.totalRevenue),
              formatMoneyVnd(model.sales.totals.totalCost),
              formatMoneyVnd(model.sales.totals.totalProfit),
            ]
          : undefined,
        emptyMessage: 'Chưa có dữ liệu Sales',
      }),
      pdfSectionHeading(`5. Top khách hàng (${model.periodLabel})`),
      buildPdfTable({
        widths: [28, '*', 108, 60],
        headers: [
          { label: 'Hạng', align: 'left' },
          { label: 'Khách hàng', align: 'left' },
          { label: 'Chi tiêu', align: 'right' },
          { label: 'Tỷ trọng DT', align: 'right' },
        ],
        rows: model.customers.items.map((c) => [
          `#${c.rank}`,
          c.customerName,
          formatMoneyVnd(c.spend),
          formatPercentRatio(c.share),
        ]),
        totalRow: model.customers.items.length
          ? [
              '',
              'TỔNG TOP KHÁCH HÀNG',
              formatMoneyVnd(model.customers.totalSpend),
              formatPercentRatio(model.customers.totalShare),
            ]
          : undefined,
        emptyMessage: 'Chưa có dữ liệu khách hàng trong kỳ',
      }),
      pdfSectionHeading(`6. Chi phí nhà cung cấp (${model.periodLabel})`),
      buildPdfTable({
        widths: [96, '*', 42, 102, 54],
        headers: [
          { label: 'Mã NCC', align: 'left' },
          { label: 'Nhà cung cấp', align: 'left' },
          { label: 'Số HS', align: 'right' },
          { label: 'Chi phí thuần', align: 'right' },
          { label: 'Tỷ trọng', align: 'right' },
        ],
        rows: model.suppliers.items.map((row) => [
          row.supplierCode,
          row.supplierName,
          row.dossierCount === '' ? '—' : formatIntegerCount(row.dossierCount),
          formatMoneyVnd(row.amount),
          formatPercentRatio(row.share),
        ]),
        totalRow: model.suppliers.items.length
          ? [
              '',
              'TỔNG CHI PHÍ NCC',
              '—',
              formatMoneyVnd(model.suppliers.totalSpend),
              model.suppliers.totalSpend > 0 ? '100.0%' : '0.0%',
            ]
          : undefined,
        emptyMessage: 'Chưa có dữ liệu nhà cung cấp trong kỳ',
      }),
    ],
    footer: buildPdfFooter(model.exportedAt),
  };
}

export async function generateRevenueOverviewBlob(
  format: 'PDF' | 'XLSX',
  data: RevenueOverviewExportData,
): Promise<Blob> {
  if (format === 'XLSX') {
    return buildRevenueOverviewExcel(data);
  }
  const { renderBrandedPdfBlob } = await import('@/lib/pdf-organization-brand');
  return renderBrandedPdfBlob((brand) => buildRevenueOverviewPdf(data, brand));
}
