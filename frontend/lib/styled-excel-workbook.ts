import * as XLSX from 'xlsx';

export type ExcelCellKind = 'text' | 'money' | 'count' | 'percent' | 'decimal' | 'date';

export interface ExcelColumnSpec {
  key: string;
  label: string;
  width: number;
  kind?: ExcelCellKind;
}

export interface ExcelTableRow {
  values: Record<string, unknown>;
  cellKinds?: ExcelCellKind[];
}

export interface ExcelTableBlock {
  sectionTitle?: string;
  columns: ExcelColumnSpec[];
  rows: ExcelTableRow[];
  totalRow?: Record<string, unknown>;
  totalRows?: Record<string, unknown>[];
  emptyMessage?: string;
  autofilter?: boolean;
}

export interface ExcelSheetSpec {
  name: string;
  title: string;
  subtitle: string;
  tables: ExcelTableBlock[];
}

type StyledRowMeta =
  | { kind: 'title' }
  | { kind: 'subtitle' }
  | { kind: 'section' }
  | { kind: 'header' }
  | { kind: 'data'; alternate: boolean; columns: ExcelColumnSpec[]; cellKinds?: ExcelCellKind[] }
  | { kind: 'total'; columns: ExcelColumnSpec[] }
  | { kind: 'blank' };

const ExcelStyle = {
  Default: 0,
  Title: 1,
  Subtitle: 2,
  Header: 3,
  DataTextEven: 4,
  DataTextOdd: 5,
  DataNumberEven: 6,
  DataNumberOdd: 7,
  DataPercentEven: 8,
  DataPercentOdd: 9,
  DataDecimalEven: 10,
  DataDecimalOdd: 11,
  DataDateEven: 12,
  DataDateOdd: 13,
  TotalText: 14,
  TotalNumber: 15,
  TotalPercent: 16,
  TotalDecimal: 17,
  SectionHeader: 18,
} as const;

const FORMULA_PREFIX = /^[\s\r\n]*[=+\-@\t\r\n]/;

export function safeNumber(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function shareRatio(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return part / total;
}

export function sanitizeSpreadsheetText(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return FORMULA_PREFIX.test(text) ? `'${text}` : text;
}

export function toExcelTableRows(records: Record<string, unknown>[]): ExcelTableRow[] {
  return records.map((values) => ({ values }));
}

export function extractVietnamDateParts(
  value: unknown,
): { year: number; month: number; day: number } | null {
  if (!value) return null;
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (name: string) => Number(parts.find((p) => p.type === name)?.value);
  return { year: part('year'), month: part('month'), day: part('day') };
}

function toExcelDateSerial(value: unknown): number | '' {
  const p = extractVietnamDateParts(value);
  return p ? (Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(1899, 11, 30)) / 86400000 : '';
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4">
<numFmt numFmtId="164" formatCode="#,##0"/>
<numFmt numFmtId="165" formatCode="0.0%"/>
<numFmt numFmtId="166" formatCode="0.0"/>
<numFmt numFmtId="167" formatCode="dd/mm/yyyy"/>
</numFmts>
<fonts count="4">
<font><sz val="11"/><name val="Calibri"/><color rgb="FF20352E"/></font>
<font><b/><sz val="15"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
<font><b/><sz val="11"/><name val="Calibri"/><color rgb="FF075D49"/></font>
</fonts>
<fills count="7">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
${['FF075D49', 'FF087B64', 'FFF0F6F3', 'FFFFF2D9', 'FFE2EFEA']
  .map(
    (color) =>
      `<fill><patternFill patternType="solid"><fgColor rgb="${color}"/><bgColor indexed="64"/></patternFill></fill>`,
  )
  .join('')}
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left/><right/><top/><bottom style="thin"><color rgb="FFD7E4DD"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="19">
${[
  [0, 0, 0, 0],   // 0: Default
  [0, 1, 2, 0],   // 1: Title
  [0, 3, 4, 0],   // 2: Subtitle
  [0, 2, 3, 0],   // 3: Header
  [0, 0, 0, 1],   // 4: DataTextEven
  [0, 0, 4, 1],   // 5: DataTextOdd
  [164, 0, 0, 1], // 6: DataNumberEven
  [164, 0, 4, 1], // 7: DataNumberOdd
  [165, 0, 0, 1], // 8: DataPercentEven
  [165, 0, 4, 1], // 9: DataPercentOdd
  [166, 0, 0, 1], // 10: DataDecimalEven
  [166, 0, 4, 1], // 11: DataDecimalOdd
  [167, 0, 0, 1], // 12: DataDateEven
  [167, 0, 4, 1], // 13: DataDateOdd
  [0, 3, 5, 1],   // 14: TotalText
  [164, 3, 5, 1], // 15: TotalNumber
  [165, 3, 5, 1], // 16: TotalPercent
  [166, 3, 5, 1], // 17: TotalDecimal
  [0, 3, 6, 1],   // 18: SectionHeader
]
  .map(
    ([n, f, fill, b]) =>
      `<xf numFmtId="${n}" fontId="${f}" fillId="${fill}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>`,
  )
  .join('')}
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function resolveDataStyleId(kind: ExcelCellKind | undefined, alternate: boolean): number {
  switch (kind) {
    case 'money':
    case 'count':
      return alternate ? ExcelStyle.DataNumberOdd : ExcelStyle.DataNumberEven;
    case 'percent':
      return alternate ? ExcelStyle.DataPercentOdd : ExcelStyle.DataPercentEven;
    case 'decimal':
      return alternate ? ExcelStyle.DataDecimalOdd : ExcelStyle.DataDecimalEven;
    case 'date':
      return alternate ? ExcelStyle.DataDateOdd : ExcelStyle.DataDateEven;
    default:
      return alternate ? ExcelStyle.DataTextOdd : ExcelStyle.DataTextEven;
  }
}

function resolveTotalStyleId(kind: ExcelCellKind | undefined): number {
  switch (kind) {
    case 'money':
    case 'count':
      return ExcelStyle.TotalNumber;
    case 'percent':
      return ExcelStyle.TotalPercent;
    case 'decimal':
      return ExcelStyle.TotalDecimal;
    default:
      return ExcelStyle.TotalText;
  }
}

function convertExcelCell(value: unknown, kind: ExcelCellKind | undefined): string | number {
  if (value === null || value === undefined || value === '') return '';
  if (kind === 'date') return toExcelDateSerial(value);
  if (kind === 'money' || kind === 'count' || kind === 'percent' || kind === 'decimal') {
    return safeNumber(value);
  }
  return sanitizeSpreadsheetText(value);
}

function buildWorksheetData(spec: ExcelSheetSpec): {
  sheet: XLSX.WorkSheet;
  rowMeta: StyledRowMeta[];
  freezeRow: number;
} {
  const maxCols = Math.max(2, ...spec.tables.map((table) => table.columns.length));
  const aoa: Array<Array<string | number>> = [];
  const rowMeta: StyledRowMeta[] = [];
  const merges: XLSX.Range[] = [];
  const rowHeights: XLSX.RowInfo[] = [];

  const pushMergedRow = (text: string, meta: StyledRowMeta, height: number) => {
    const rowIdx = aoa.length;
    aoa.push([sanitizeSpreadsheetText(text)]);
    rowMeta.push(meta);
    merges.push({ s: { r: rowIdx, c: 0 }, e: { r: rowIdx, c: maxCols - 1 } });
    rowHeights.push({ hpt: height });
  };

  pushMergedRow(spec.title, { kind: 'title' }, 32);
  pushMergedRow(spec.subtitle, { kind: 'subtitle' }, 22);

  aoa.push([]);
  rowMeta.push({ kind: 'blank' });
  rowHeights.push({ hpt: 10 });

  let singleTableHeaderRow = 0;
  let autofilterRef: string | undefined;

  spec.tables.forEach((table, tableIndex) => {
    if (tableIndex > 0) {
      aoa.push([]);
      rowMeta.push({ kind: 'blank' });
      rowHeights.push({ hpt: 14 });
    }
    if (table.sectionTitle) {
      pushMergedRow(table.sectionTitle, { kind: 'section' }, 24);
    }

    const headerRowOneBased = aoa.length + 1;
    if (spec.tables.length === 1 && singleTableHeaderRow === 0) {
      singleTableHeaderRow = headerRowOneBased;
    }

    aoa.push(table.columns.map((col) => sanitizeSpreadsheetText(col.label)));
    rowMeta.push({ kind: 'header' });
    rowHeights.push({ hpt: 28 });

    if (table.rows.length === 0) {
      aoa.push([sanitizeSpreadsheetText(table.emptyMessage || 'Chưa có dữ liệu trong kỳ')]);
      rowMeta.push({ kind: 'data', alternate: false, columns: table.columns });
      merges.push({
        s: { r: aoa.length - 1, c: 0 },
        e: { r: aoa.length - 1, c: table.columns.length - 1 },
      });
      rowHeights.push({ hpt: 22 });
    } else {
      table.rows.forEach((row, index) => {
        aoa.push(
          table.columns.map((col, colIndex) =>
            convertExcelCell(row.values[col.key], row.cellKinds?.[colIndex] ?? col.kind),
          ),
        );
        rowMeta.push({
          kind: 'data',
          alternate: index % 2 === 1,
          columns: table.columns,
          cellKinds: row.cellKinds,
        });
        rowHeights.push({ hpt: 22 });
      });
    }

    if (spec.tables.length === 1 && table.autofilter) {
      const endRow = headerRowOneBased + table.rows.length;
      autofilterRef = `A${headerRowOneBased}:${XLSX.utils.encode_col(table.columns.length - 1)}${endRow}`;
    }

    const resolvedTotals = table.totalRows?.length
      ? table.totalRows
      : table.totalRow
        ? [table.totalRow]
        : [];
    for (const totalRow of resolvedTotals) {
      aoa.push(table.columns.map((col) => convertExcelCell(totalRow[col.key], col.kind)));
      rowMeta.push({ kind: 'total', columns: table.columns });
      rowHeights.push({ hpt: 24 });
    }
  });

  const colWidths = Array.from({ length: maxCols }, (_, colIndex) => {
    const widths = spec.tables
      .map((table) => table.columns[colIndex]?.width)
      .filter((w): w is number => typeof w === 'number');
    return { wch: widths.length ? Math.max(...widths) : 18 };
  });

  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  sheet['!cols'] = colWidths;
  sheet['!rows'] = rowHeights;
  sheet['!merges'] = merges;
  if (autofilterRef) {
    sheet['!autofilter'] = { ref: autofilterRef };
  }

  return { sheet, rowMeta, freezeRow: singleTableHeaderRow };
}

/**
 * Single styled OOXML `.xlsx` engine shared across `/reports` and `/revenue`:
 * applies consistent SkyLux palette, numeric/date formats, formula-injection
 * neutralization, optional autofilter, and freeze panes on single-table sheets.
 */
export function buildStyledExcelWorkbook(specs: ExcelSheetSpec[]): Blob {
  const workbook = XLSX.utils.book_new();
  const sheetMetas: Array<{ rowMeta: StyledRowMeta[]; freezeRow: number }> = [];

  for (const spec of specs) {
    const built = buildWorksheetData(spec);
    XLSX.utils.book_append_sheet(workbook, built.sheet, spec.name);
    sheetMetas.push({ rowMeta: built.rowMeta, freezeRow: built.freezeRow });
  }

  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx', cellStyles: true });
  const archive = XLSX.CFB.read(new Uint8Array(bytes), { type: 'array' });
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  const replacePart = (path: string, transform: (xml: string) => string) => {
    const index = archive.FullPaths.findIndex((p: string) => p.endsWith('/' + path));
    if (index < 0) throw new Error(`Không tìm thấy thành phần ${path} của tệp Excel`);
    const entry = archive.FileIndex[index];
    const content = encoder.encode(transform(decoder.decode(entry.content)));
    entry.content = content;
    entry.size = content.length;
  };

  replacePart('xl/styles.xml', () => STYLES_XML);

  sheetMetas.forEach(({ rowMeta, freezeRow }, sheetIndex) => {
    replacePart(`xl/worksheets/sheet${sheetIndex + 1}.xml`, (xml) => {
      const styled = xml.replace(
        /<c\b([^>]*\br="([A-Z]+)(\d+)"[^>]*)(\/?)>/g,
        (_match, attrs: string, letters: string, rowText: string, selfClosing: string) => {
          const rowNumber = Number(rowText);
          const meta = rowMeta[rowNumber - 1];
          const colIndex = XLSX.utils.decode_col(letters);
          let styleId: number = ExcelStyle.Default;

          if (meta) {
            switch (meta.kind) {
              case 'title':
                styleId = ExcelStyle.Title;
                break;
              case 'subtitle':
                styleId = ExcelStyle.Subtitle;
                break;
              case 'section':
                styleId = ExcelStyle.SectionHeader;
                break;
              case 'header':
                styleId = ExcelStyle.Header;
                break;
              case 'data': {
                const cellKind = meta.cellKinds?.[colIndex] ?? meta.columns[colIndex]?.kind;
                styleId = resolveDataStyleId(cellKind, meta.alternate);
                break;
              }
              case 'total':
                styleId = resolveTotalStyleId(meta.columns[colIndex]?.kind);
                break;
              default:
                styleId = ExcelStyle.Default;
            }
          }
          return `<c${attrs.replace(/\s+s="[^"]*"/g, '')} s="${styleId}"${selfClosing}>`;
        },
      );

      if (freezeRow > 0) {
        return styled.replace(
          /<sheetViews>[\s\S]*?<\/sheetViews>/,
          `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${freezeRow}" topLeftCell="A${freezeRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`,
        );
      }
      return styled;
    });
  });

  const output = XLSX.CFB.write(archive, { type: 'array', fileType: 'zip' });
  return new Blob([new Uint8Array(output)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
