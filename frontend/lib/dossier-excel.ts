import * as XLSX from 'xlsx';
import type { DossierItem } from '@/types/dossier';
import type { EstimateItem } from '@/types/estimate';
import { DossierCellStyle as S, styleDossierWorkbook, type DossierSheetLayout } from './dossier-excel-styles';

const number = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const date = (value?: string | null): string => {
  if (!value) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? match[3] + '/' + match[2] + '/' + match[1] : value;
};

type SheetKind = 'info' | 'revenue' | 'cost';
const infoSections = new Set([3, 11, 18]);

function addSheet(
  book: XLSX.WorkBook, name: string, rows: (string | number)[][], widths: number[],
  kind: SheetKind, layouts: DossierSheetLayout[],
) {
  const sheet = XLSX.utils.aoa_to_sheet(rows.map((row) =>
    Array.from({ length: widths.length }, (_, col) => row[col] ?? ''),
  ));
  sheet['!cols'] = widths.map((wch) => ({ wch }));
  sheet['!rows'] = rows.map((row, index) => {
    if (index === 0) return { hpt: 36 };
    if (index === 1) return { hpt: 25 };
    if (index === 2) return { hpt: 10 };
    if ((kind === 'info' && infoSections.has(index)) || (kind !== 'info' && index === 3)) return { hpt: 29 };
    const lines = Math.max(1, ...row.map((value, col) =>
      String(value).split('\n').reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / Math.max(8, widths[col] - 4))), 0),
    ));
    return { hpt: Math.min(85, Math.max(25, lines * 15 + 8)) };
  });
  const fullRow = (r: number): XLSX.Range => ({ s: { r, c: 0 }, e: { r, c: widths.length - 1 } });
  sheet['!merges'] = [fullRow(0), fullRow(1)];
  if (kind === 'info') {
    for (const row of infoSections) sheet['!merges'].push(fullRow(row));
  } else {
    sheet['!merges'].push({ s: { r: rows.length - 1, c: 0 }, e: { r: rows.length - 1, c: kind === 'revenue' ? 6 : 7 } });
    sheet['!autofilter'] = { ref: 'A4:' + XLSX.utils.encode_col(widths.length - 1) + (rows.length - 1) };
  }
  const moneyCols = kind === 'revenue' ? [5, 7, 8] : [6, 8, 9];
  const numberCols = kind === 'revenue' ? [3, 4] : [4, 5];
  const percentCol = kind === 'revenue' ? 6 : 7;
  layouts.push({
    frozenRows: 4,
    styleAt: (row, col) => {
      if (row === 0) return S.Title;
      if (row === 1) return S.Subtitle;
      if (row === 2) return S.Default;
      if (kind === 'info') {
        if (infoSections.has(row)) return S.Section;
        if (col === 0) return S.InfoLabel;
        return row >= 25 ? S.InfoMoney : S.InfoValue;
      }
      if (row === 3) return S.Header;
      if (row === rows.length - 1) return moneyCols.includes(col) ? S.TotalMoney : S.TotalLabel;
      const alt = row % 2 === 1;
      if (moneyCols.includes(col)) return alt ? S.MoneyAlt : S.Money;
      if (numberCols.includes(col)) return alt ? S.NumberAlt : S.Number;
      if (col === percentCol) return alt ? S.PercentAlt : S.Percent;
      return alt ? S.TextAlt : S.Text;
    },
  });
  XLSX.utils.book_append_sheet(book, sheet, name);
}

export function buildDossierExcel(dossier: Partial<DossierItem>, estimate?: EstimateItem): Blob {
  const book = XLSX.utils.book_new();
  const layouts: DossierSheetLayout[] = [];
  const code = dossier.displayCode || dossier.code || '';
  const subtitle = [code, dossier.name, estimate ? 'Dự toán v' + estimate.versionNo : ''].filter(Boolean).join('  •  ');
  const info: (string | number)[][] = [
    ['CHI TIẾT HỒ SƠ'],
    [subtitle],
    [],
    ['01  THÔNG TIN HỒ SƠ'],
    ['Mã hồ sơ', code],
    ['Tên hồ sơ / Tour', dossier.name || ''],
    ['Trạng thái', dossier.status || ''],
    ['Tuyến đường', dossier.route || ''],
    ['Ngày bắt đầu', date(dossier.startDate)],
    ['Ngày kết thúc', date(dossier.endDate)],
    ['Thời lượng', dossier.tourDuration || ''],
    ['02  KHÁCH HÀNG VÀ PHỤ TRÁCH'],
    ['Mã khách hàng', dossier.customer?.displayCode || dossier.customer?.code || ''],
    ['Tên khách hàng', dossier.customer?.displayName || dossier.customerName || ''],
    ['Số điện thoại', dossier.customer?.phone || ''],
    ['Email', dossier.customer?.email || ''],
    ['Sales phụ trách', dossier.salesUser?.fullName || ''],
    ['Điều hành phụ trách', dossier.operatorUser?.fullName || ''],
    ['03  DỰ TOÁN VÀ TÀI CHÍNH'],
    ['Mảng', dossier.businessLineName || dossier.businessLine?.name || ''],
    ['Loại hình', dossier.marketTypeName || dossier.marketType?.name || ''],
    ['Ngày ghi nhận doanh thu', date(dossier.revenueRecognitionDate)],
    ['Phiên bản dự toán', estimate?.versionNo ?? ''],
    ['Trạng thái dự toán', estimate?.status || ''],
    ['Tiền tệ', estimate?.currency || 'VND'],
    ['Tổng doanh thu', estimate ? number(estimate.totalRevenue) : ''],
    ['Tổng chi phí', estimate ? number(estimate.totalCost) : ''],
    ['Lợi nhuận', estimate ? number(estimate.totalProfit) : ''],
  ];
  addSheet(book, 'Thông tin hồ sơ', info, [32, 72], 'info', layouts);

  const revenue = estimate?.revenueLines || [];
  const cost = estimate?.costLines || [];
  const unit = (line: { unit?: { name?: string; code?: string } }) => line.unit?.name || line.unit?.code || '';
  const revenueRows: (string | number)[][] = [
    ['CHI TIẾT DOANH THU'], [subtitle], [],
    ['Hạng mục', 'Diễn giải', 'Đơn vị', 'Số lượng', 'Hệ số', 'Đơn giá', 'VAT (%)', 'Trước VAT', 'Thành tiền', 'Ghi chú'],
    ...revenue.map((line) => [
      line.passengerType?.name || line.description || '', line.description || '', unit(line),
      number(line.quantity), number(line.multiplier), number(line.unitPrice), number(line.vatRate),
      number(line.netAmount), number(line.grossAmount), line.note || '',
    ]),
    ['TỔNG CỘNG', '', '', '', '', '', '', revenue.reduce((s, l) => s + number(l.netAmount), 0),
      revenue.reduce((s, l) => s + number(l.grossAmount), 0), ''],
  ];
  addSheet(book, 'Doanh thu', revenueRows, [25, 45, 16, 14, 12, 20, 12, 22, 22, 35], 'revenue', layouts);
  const costRows: (string | number)[][] = [
    ['CHI TIẾT CHI PHÍ'], [subtitle], [],
    ['Hạng mục', 'Diễn giải', 'Nhà cung cấp', 'Đơn vị', 'Số lượng', 'Hệ số', 'Đơn giá', 'VAT (%)', 'Trước VAT', 'Thành tiền', 'Ghi chú'],
    ...cost.map((line) => [
      line.categoryTitle || line.serviceCategory?.name || '', line.description || '',
      line.supplier?.name || line.supplier?.displayName || '', unit(line),
      number(line.quantity), number(line.multiplier), number(line.unitPrice), number(line.vatRate),
      number(line.netAmount), number(line.grossAmount), line.note || '',
    ]),
    ['TỔNG CỘNG', '', '', '', '', '', '', '', cost.reduce((s, l) => s + number(l.netAmount), 0),
      cost.reduce((s, l) => s + number(l.grossAmount), 0), ''],
  ];
  addSheet(book, 'Chi phí', costRows, [25, 45, 30, 16, 14, 12, 20, 12, 22, 22, 35], 'cost', layouts);
  const bytes = styleDossierWorkbook(book, layouts);
  return new Blob([new Uint8Array(bytes)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
