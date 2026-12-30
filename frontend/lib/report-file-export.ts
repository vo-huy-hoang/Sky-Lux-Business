import type { ReportType } from '@/types/report';
import {
  buildPdfBrandHeaderCell,
  buildPdfFooter,
  formatExportedAtVi,
  PDF_TABLE_LAYOUT,
  type PdfOrganizationBrand,
} from '@/lib/pdf-organization-brand';
import {
  buildStyledExcelWorkbook,
  extractVietnamDateParts,
  safeNumber,
  type ExcelCellKind,
  type ExcelColumnSpec,
} from '@/lib/styled-excel-workbook';

type Row = Record<string, unknown>;
type Column = ExcelColumnSpec & { kind?: ExcelCellKind };

const titles: Record<ReportType, string> = {
  revenue: 'BÁO CÁO DOANH THU',
  'sales-performance': 'BÁO CÁO HIỆU SUẤT SALES',
  customer: 'BÁO CÁO KHÁCH HÀNG',
  supplier: 'BÁO CÁO NHÀ CUNG CẤP',
};

const columns: Record<ReportType, Column[]> = {
  revenue: [
    { key: 'dossierCode', label: 'Mã hồ sơ', width: 22 },
    { key: 'customerName', label: 'Khách hàng', width: 26 },
    { key: 'salesUserName', label: 'Sales', width: 23 },
    { key: 'approvedAt', label: 'Ngày duyệt', width: 15, kind: 'date' },
    { key: 'revenueNet', label: 'Doanh thu', width: 19, kind: 'money' },
    { key: 'costNet', label: 'Chi phí', width: 19, kind: 'money' },
    { key: 'profit', label: 'Lợi nhuận', width: 19, kind: 'money' },
    { key: 'customerOutstanding', label: 'Còn phải thu', width: 20, kind: 'money' },
  ],
  'sales-performance': [
    { key: 'salesUserName', label: 'Sales', width: 26 },
    { key: 'employeeCode', label: 'Mã NV', width: 15 },
    { key: 'dossierCount', label: 'Số hồ sơ', width: 14, kind: 'count' },
    { key: 'successfulDossierCount', label: 'Hồ sơ thành công', width: 21, kind: 'count' },
    { key: 'closeRate', label: 'Tỷ lệ chốt', width: 15, kind: 'percent' },
    { key: 'revenueNet', label: 'Doanh thu', width: 20, kind: 'money' },
    { key: 'profit', label: 'Lợi nhuận', width: 20, kind: 'money' },
  ],
  customer: [
    { key: 'customerCode', label: 'Mã KH', width: 18 },
    { key: 'customerName', label: 'Khách hàng', width: 28 },
    { key: 'customerType', label: 'Loại', width: 16 },
    { key: 'dossierCount', label: 'Số hồ sơ', width: 14, kind: 'count' },
    { key: 'revenueNet', label: 'Doanh thu', width: 20, kind: 'money' },
    { key: 'profit', label: 'Lợi nhuận', width: 20, kind: 'money' },
    { key: 'customerOutstanding', label: 'Còn phải thu', width: 20, kind: 'money' },
  ],
  supplier: [
    { key: 'supplierCode', label: 'Mã NCC', width: 19 },
    { key: 'supplierName', label: 'Nhà cung cấp', width: 30 },
    { key: 'supplierStatus', label: 'Trạng thái', width: 18 },
    { key: 'dossierCount', label: 'Số hồ sơ', width: 14, kind: 'count' },
    { key: 'costNet', label: 'Chi phí', width: 21, kind: 'money' },
  ],
};

function valueFor(row: Row, column: Column): unknown {
  return column.key === 'approvedAt' ? row.approvedAt || row.lockedAt : row[column.key];
}

function displayValue(row: Row, column: Column): string {
  const value = valueFor(row, column);
  if (column.kind === 'date') {
    const p = extractVietnamDateParts(value);
    return p
      ? `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year}`
      : '—';
  }
  if (column.kind === 'percent') {
    return `${safeNumber(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`;
  }
  if (column.kind === 'money' || column.kind === 'count') {
    return safeNumber(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
  }
  return value === null || value === undefined || value === '' ? '—' : String(value);
}

function reportColumns(rows: Row[], type: ReportType): Column[] {
  const result = [...columns[type]];
  const currencies = new Set(rows.map((row) => String(row.currency || 'VND')));
  if (currencies.size > 1) result.push({ key: 'currency', label: 'Tiền tệ', width: 12 });
  return result;
}

function totals(rows: Row[], cols: Column[]): Row[] {
  if (!rows.length) return [];
  const groups = new Map<string, Row>();
  for (const row of rows) {
    const currency = String(row.currency || 'VND');
    const total = groups.get(currency) || { currency };
    for (const col of cols) {
      if (col.kind === 'money' || col.kind === 'count') {
        total[col.key] = safeNumber(total[col.key]) + safeNumber(row[col.key]);
      }
    }
    groups.set(currency, total);
  }
  return [...groups.entries()].map(([currency, total]) => ({
    ...total,
    [cols[0].key]: groups.size > 1 ? `TỔNG (${currency})` : 'TỔNG CỘNG',
  }));
}

function periodLabel(start?: string, end?: string): string {
  const label = (value?: string) =>
    value ? displayValue({ date: value }, { key: 'date', label: '', width: 0, kind: 'date' }) : '—';
  return `Kỳ báo cáo: ${label(start)} – ${label(end)}`;
}

export function buildReportExcel(
  type: ReportType,
  rows: Row[],
  start?: string,
  end?: string,
): Blob {
  const cols = reportColumns(rows, type);
  const totalRows = totals(rows, cols);
  const currencies = [...new Set(rows.map((row) => String(row.currency || 'VND')))].join(', ') || 'VND';

  const normalizedRows = rows.map((row) => {
    const values: Row = {};
    for (const col of cols) {
      const raw = valueFor(row, col);
      values[col.key] = col.kind === 'percent' ? safeNumber(raw) / 100 : raw;
    }
    return { values };
  });

  const normalizedTotals = totalRows.map((row) => {
    const values: Row = {};
    cols.forEach((col, index) => {
      if (
        index === 0 ||
        col.kind === 'money' ||
        col.kind === 'count' ||
        col.key === 'currency'
      ) {
        values[col.key] = row[col.key];
      } else {
        values[col.key] = '';
      }
    });
    return values;
  });

  return buildStyledExcelWorkbook([
    {
      name: 'Báo cáo',
      title: titles[type],
      subtitle: `${periodLabel(start, end)}  |  Đơn vị tiền tệ: ${currencies}`,
      tables: [
        {
          columns: cols,
          rows: normalizedRows,
          totalRows: normalizedTotals,
          autofilter: true,
        },
      ],
    },
  ]);
}

export function buildReportPdf(
  type: ReportType,
  rows: Row[],
  start?: string,
  end?: string,
  brand?: PdfOrganizationBrand,
) {
  const cols = reportColumns(rows, type);
  const totalRows = totals(rows, cols);
  const currencies = [...new Set(rows.map((row) => String(row.currency || 'VND')))];
  const exportedAt = formatExportedAtVi(new Date());

  const body = [
    cols.map((col) => ({ text: col.label, bold: true, color: '#ffffff', fillColor: '#075d49' })),
    ...rows.map((row, index) =>
      cols.map((col) => ({
        text: displayValue(row, col),
        alignment:
          col.kind === 'money' || col.kind === 'count' || col.kind === 'percent'
            ? 'right'
            : 'left',
        fillColor: index % 2 ? '#f0f6f3' : '#ffffff',
      })),
    ),
    ...totalRows.map((row) =>
      cols.map((col) => ({
        text: row[col.key] == null ? '' : displayValue(row, col),
        bold: true,
        fillColor: '#fff2d9',
        alignment: col.kind === 'money' || col.kind === 'count' ? 'right' : 'left',
      })),
    ),
  ];

  const weight = cols.reduce((sum, col) => sum + col.width, 0);
  const availableWidth = 780 - cols.length * 8 - (cols.length + 1) * 0.5;
  const widths = cols.map((col) => Math.floor((availableWidth * col.width) / weight));

  return {
    info: { title: titles[type] },
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [30, 30, 30, 36],
    defaultStyle: { font: 'Roboto', fontSize: 8, color: '#20352e' },
    content: [
      {
        columns: [
          buildPdfBrandHeaderCell(brand, { width: 145, fit: [130, 42] }),
          {
            width: '*',
            stack: [
              { text: titles[type], bold: true, fontSize: 16, color: '#075d49', alignment: 'center' },
              { text: periodLabel(start, end), alignment: 'center', margin: [0, 4, 0, 0] },
            ],
          },
          { text: '', width: 145 },
        ],
        margin: [0, 0, 0, 16],
      },
      {
        text: currencies.length ? `Đơn vị tiền tệ: ${currencies.join(', ')}` : 'Không có dữ liệu',
        margin: [0, 0, 0, 6],
        color: '#52635b',
      },
      {
        table: { headerRows: 1, dontBreakRows: true, widths, body },
        layout: PDF_TABLE_LAYOUT,
      },
    ],
    footer: buildPdfFooter(exportedAt),
  };
}
