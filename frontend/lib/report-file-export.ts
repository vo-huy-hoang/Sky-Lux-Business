import * as XLSX from 'xlsx';
import type { ReportType } from '@/types/report';

type Row = Record<string, unknown>;
type Kind = 'text' | 'money' | 'count' | 'date' | 'percent';
type Column = { key: string; label: string; width: number; kind?: Kind };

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

function numeric(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function dateParts(value: unknown): { year: number; month: number; day: number } | null {
  if (!value) return null;
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const part = (name: string) => Number(parts.find((p) => p.type === name)?.value);
  return { year: part('year'), month: part('month'), day: part('day') };
}

function valueFor(row: Row, column: Column): unknown {
  return column.key === 'approvedAt' ? row.approvedAt || row.lockedAt : row[column.key];
}

function displayValue(row: Row, column: Column): string {
  const value = valueFor(row, column);
  if (column.kind === 'date') {
    const p = dateParts(value);
    return p ? `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year}` : '—';
  }
  if (column.kind === 'percent') return `${numeric(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`;
  if (column.kind === 'money' || column.kind === 'count') {
    return numeric(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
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
        total[col.key] = numeric(total[col.key]) + numeric(row[col.key]);
      }
    }
    groups.set(currency, total);
  }
  return [...groups.entries()].map(([currency, total]) => ({
    ...total, [cols[0].key]: groups.size > 1 ? `TỔNG (${currency})` : 'TỔNG CỘNG',
  }));
}

function periodLabel(start?: string, end?: string): string {
  const label = (value?: string) => value ? displayValue({ date: value }, { key: 'date', label: '', width: 0, kind: 'date' }) : '—';
  return `Kỳ báo cáo: ${label(start)} – ${label(end)}`;
}

const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Calibri"/><color rgb="FF20352E"/></font>
<font><b/><sz val="16"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><color rgb="FF075D49"/></font></fonts>
<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
${['FF075D49','FF087B64','FFF0F6F3','FFFFF2D9'].map((c) => `<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}</fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>
<border><left/><right/><top/><bottom style="thin"><color rgb="FFD7E4DD"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="15">
${[
  [0,0,0,0], [0,1,2,0], [0,3,4,0], [0,2,3,0],
  [0,0,0,1], [0,0,4,1], [164,0,0,1], [164,0,4,1],
  [165,0,0,1], [165,0,4,1], [10,0,0,1], [10,0,4,1],
  [0,3,5,1], [164,3,5,1], [1,3,5,1],
].map(([n,f,fill,b]) => `<xf numFmtId="${n}" fontId="${f}" fillId="${fill}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>`).join('')}
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export function buildReportExcel(type: ReportType, rows: Row[], start?: string, end?: string): Blob {
  const cols = reportColumns(rows, type);
  const totalRows = totals(rows, cols);
  const convert = (row: Row, col: Column) => {
    const value = valueFor(row, col);
    if (col.kind === 'date') {
      const p = dateParts(value);
      return p ? (Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(1899, 11, 30)) / 86400000 : '';
    }
    if (col.kind === 'percent') return numeric(value) / 100;
    if (col.kind === 'money' || col.kind === 'count') return numeric(value);
    return value == null ? '' : String(value);
  };
  const sheet = XLSX.utils.aoa_to_sheet([
    [titles[type]], [
      `${periodLabel(start, end)}  |  Đơn vị tiền tệ: ${[...new Set(rows.map((row) => String(row.currency || 'VND')))].join(', ') || 'VND'}`,
    ], [], cols.map((c) => c.label),
    ...rows.map((row) => cols.map((col) => convert(row, col))),
    ...totalRows.map((row) => cols.map((col, index) =>
      index === 0 || col.kind === 'money' || col.kind === 'count' || col.key === 'currency'
        ? convert(row, col) : '')),
  ]);
  sheet['!cols'] = cols.map((col) => ({ wch: col.width }));
  sheet['!rows'] = [{ hpt: 34 }, { hpt: 24 }, { hpt: 10 }, { hpt: 30 }];
  sheet['!merges'] = [0, 1].map((r) => ({ s: { r, c: 0 }, e: { r, c: cols.length - 1 } }));
  sheet['!autofilter'] = { ref: `A4:${XLSX.utils.encode_col(cols.length - 1)}${4 + rows.length}` };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Báo cáo');
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx', cellStyles: true });
  // SheetJS CE does not write cell formatting. Replace the generated style table
  // and assign styles to the cells in the existing OOXML archive.
  const archive = XLSX.CFB.read(new Uint8Array(bytes), { type: 'array' });
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const replacePart = (path: string, transform: (xml: string) => string) => {
    const index = archive.FullPaths.findIndex((p: string) => p.endsWith('/' + path));
    if (index < 0) throw new Error('Không tìm thấy thành phần của tệp Excel');
    const entry = archive.FileIndex[index];
    const content = encoder.encode(transform(decoder.decode(entry.content)));
    entry.content = content;
    entry.size = content.length;
  };
  replacePart('xl/styles.xml', () => stylesXml);
  replacePart('xl/worksheets/sheet1.xml', (xml) => {
    const styled = xml.replace(/<c\b([^>]*\br="([A-Z]+)(\d+)"[^>]*)>/g, (_match, attrs: string, letters: string, rowText: string) => {
      const row = Number(rowText);
      const col = cols[XLSX.utils.decode_col(letters)];
      const alternate = (row - 5) % 2 === 1;
      let style = row === 1 ? 1 : row === 2 ? 2 : row === 4 ? 3 : 0;
      if (row >= 5 && row <= rows.length + 4) {
        style = col?.kind === 'money' || col?.kind === 'count' ? (alternate ? 7 : 6)
          : col?.kind === 'date' ? (alternate ? 9 : 8)
          : col?.kind === 'percent' ? (alternate ? 11 : 10) : (alternate ? 5 : 4);
      } else if (row > rows.length + 4) {
        style = col?.kind === 'money' ? 13 : col?.kind === 'count' ? 14 : 12;
      }
      return `<c${attrs.replace(/\s+s="[^"]*"/g, '')} s="${style}">`;
    });
    return styled.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, '<sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>');
  });
  const output = XLSX.CFB.write(archive, { type: 'array', fileType: 'zip' });
  return new Blob([new Uint8Array(output)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function buildReportPdf(type: ReportType, rows: Row[], start?: string, end?: string, logo = '') {
  const cols = reportColumns(rows, type);
  const totalRows = totals(rows, cols);
  const currencies = [...new Set(rows.map((row) => String(row.currency || 'VND')))];
  const body = [
    cols.map((col) => ({ text: col.label, bold: true, color: '#ffffff', fillColor: '#075d49' })),
    ...rows.map((row, index) => cols.map((col) => ({
      text: displayValue(row, col),
      alignment: col.kind === 'money' || col.kind === 'count' || col.kind === 'percent' ? 'right' : 'left',
      fillColor: index % 2 ? '#f0f6f3' : '#ffffff',
    }))),
    ...totalRows.map((row) => cols.map((col) => ({
      text: row[col.key] == null ? '' : displayValue(row, col),
      bold: true, fillColor: '#fff2d9',
      alignment: col.kind === 'money' || col.kind === 'count' ? 'right' : 'left',
    }))),
  ];
  const weight = cols.reduce((sum, col) => sum + col.width, 0);
  const availableWidth = 780 - cols.length * 8 - (cols.length + 1) * 0.5;
  const widths = cols.map((col) => Math.floor(availableWidth * col.width / weight));
  return {
    info: { title: titles[type] },
    pageSize: 'A4', pageOrientation: 'landscape', pageMargins: [30, 30, 30, 35],
    defaultStyle: { font: 'Roboto', fontSize: 8, color: '#20352e' },
    content: [
      {
        columns: [
          logo ? { image: logo, fit: [110, 42], width: 125 } : { text: 'SKYLUX', bold: true, fontSize: 14, width: 125 },
          { width: '*', stack: [
            { text: titles[type], bold: true, fontSize: 16, alignment: 'center' },
            { text: periodLabel(start, end), alignment: 'center', margin: [0, 4, 0, 0] },
          ] },
        ],
        margin: [0, 0, 0, 16],
      },
      { text: currencies.length ? `Đơn vị tiền tệ: ${currencies.join(', ')}` : 'Không có dữ liệu', margin: [0, 0, 0, 6], color: '#52635b' },
      {
        table: { headerRows: 1, dontBreakRows: true, widths, body },
        layout: {
          hLineWidth: () => 0.5, vLineWidth: () => 0.5,
          hLineColor: () => '#d7e4dd', vLineColor: () => '#d7e4dd',
          paddingLeft: () => 4, paddingRight: () => 4,
          paddingTop: () => 5, paddingBottom: () => 5,
        },
      },
    ],
    footer: (page: number, pages: number) => ({
      text: `${page} / ${pages}`, alignment: 'right', fontSize: 8,
      margin: [0, 8, 30, 0], color: '#52635b',
    }),
  };
}
