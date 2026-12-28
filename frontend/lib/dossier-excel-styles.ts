import * as XLSX from 'xlsx';

export enum DossierCellStyle {
  Default,
  Title,
  Subtitle,
  Section,
  Header,
  Text,
  TextAlt,
  Number,
  NumberAlt,
  Money,
  MoneyAlt,
  TotalLabel,
  TotalMoney,
  InfoLabel,
  InfoValue,
  InfoMoney,
  Percent,
  PercentAlt,
}

type Style = {
  font?: number;
  fill?: number;
  border?: number;
  format?: number;
  align?: 'left' | 'right' | 'center';
  indent?: number;
  wrap?: boolean;
};

const styles: Style[] = [
  {},
  { font: 1, fill: 2, align: 'left', indent: 1 },
  { font: 2, fill: 4, align: 'left', indent: 1 },
  { font: 3, fill: 3, align: 'left', indent: 1 },
  { font: 3, fill: 3, border: 1, align: 'center', wrap: true },
  { fill: 5, border: 1, align: 'left', indent: 1, wrap: true },
  { fill: 6, border: 1, align: 'left', indent: 1, wrap: true },
  { fill: 5, border: 1, format: 164, align: 'right', indent: 1 },
  { fill: 6, border: 1, format: 164, align: 'right', indent: 1 },
  { fill: 5, border: 1, format: 165, align: 'right', indent: 1 },
  { fill: 6, border: 1, format: 165, align: 'right', indent: 1 },
  { font: 4, fill: 7, border: 1, align: 'left', indent: 1 },
  { font: 4, fill: 7, border: 1, format: 165, align: 'right', indent: 1 },
  { font: 4, fill: 4, border: 1, align: 'left', indent: 1, wrap: true },
  { fill: 5, border: 1, align: 'left', indent: 1, wrap: true },
  { font: 4, fill: 7, border: 1, format: 165, align: 'right', indent: 1 },
  { fill: 5, border: 1, format: 166, align: 'right', indent: 1 },
  { fill: 6, border: 1, format: 166, align: 'right', indent: 1 },
];

const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3">
  <numFmt numFmtId="164" formatCode="#,##0.##"/>
  <numFmt numFmtId="165" formatCode="#,##0;[Red](#,##0);&quot;—&quot;"/>
  <numFmt numFmtId="166" formatCode="0.##&quot;%&quot;"/>
</numFmts>
<fonts count="5">
  <font><sz val="11"/><name val="Calibri"/><color rgb="FF20352E"/></font>
  <font><b/><sz val="18"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
  <font><sz val="10"/><name val="Calibri"/><color rgb="FF075D49"/></font>
  <font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
  <font><b/><sz val="11"/><name val="Calibri"/><color rgb="FF075D49"/></font>
</fonts>
<fills count="8"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
${['FF064C3B', 'FF08765E', 'FFE7F3EE', 'FFFFFFFF', 'FFF3F8F5', 'FFFFE9BE'].map((color) =>
  `<fill><patternFill patternType="solid"><fgColor rgb="${color}"/><bgColor indexed="64"/></patternFill></fill>`,
).join('')}</fills>
<borders count="2">
  <border><left/><right/><top/><bottom/><diagonal/></border>
  <border><left/><right/><top/><bottom style="thin"><color rgb="FFD5E4DC"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${styles.length}">${styles.map((s) =>
  `<xf numFmtId="${s.format || 0}" fontId="${s.font || 0}" fillId="${s.fill || 0}" borderId="${s.border || 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${s.align ? ` horizontal="${s.align}"` : ''}${s.indent ? ` indent="${s.indent}"` : ''}${s.wrap ? ' wrapText="1"' : ''}/></xf>`,
).join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

export interface DossierSheetLayout {
  frozenRows: number;
  styleAt: (row: number, column: number) => DossierCellStyle;
}

// SheetJS CE writes values and layout. Apply the Excel styles to the OOXML
// archive so the exported workbook retains them in Excel and other viewers.
export function styleDossierWorkbook(book: XLSX.WorkBook, layouts: DossierSheetLayout[]): Uint8Array {
  const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx', cellStyles: true });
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
  layouts.forEach((layout, index) => {
    replacePart(`xl/worksheets/sheet${index + 1}.xml`, (xml) => {
      const styled = xml.replace(/<c\b([^>]*\br="([A-Z]+)(\d+)"[^>]*)>/g, (_match, attrs: string, col: string, row: string) => {
        const style = layout.styleAt(Number(row) - 1, XLSX.utils.decode_col(col));
        return `<c${attrs.replace(/\s+s="[^"]*"/g, '')} s="${style}">`;
      });
      const topLeft = `A${layout.frozenRows + 1}`;
      const views = `<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="${layout.frozenRows}" topLeftCell="${topLeft}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="${topLeft}" sqref="${topLeft}"/></sheetView></sheetViews>`;
      return styled.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, views);
    });
  });
  return new Uint8Array(XLSX.CFB.write(archive, { type: 'array', fileType: 'zip' }));
}
