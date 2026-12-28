"""Generate the styled Excel template served from public/templates."""

from pathlib import Path
from xml.sax.saxutils import escape
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public/templates/skylux-import-template.xlsx"
NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG = "http://schemas.openxmlformats.org/package/2006/relationships"

HEADERS = [
    ("Mã hồ sơ", 19, 4, 1), ("Tên hồ sơ", 36, 4, 0),
    ("Mã khách hàng", 22, 5, 1), ("Tên khách hàng", 30, 5, 0),
    ("Số điện thoại", 20, 5, 1), ("Email", 36, 5, 0),
    ("Ngày sinh nhật", 19, 5, 2), ("Tuyến đường", 34, 4, 0),
    ("Ngày bắt đầu", 19, 4, 2), ("Ngày kết thúc", 19, 4, 2),
    ("Mức độ ưu tiên", 21, 6, 0), ("Loại hình", 19, 6, 0),
    ("Mảng", 24, 6, 0),
]


def cell(ref, value, style):
    return f'<c r="{ref}" s="{style}" t="inlineStr"><is><t>{escape(value)}</t></is></c>'


def validation(column, choices):
    values = ",".join(choices)
    return (f'<dataValidation type="list" allowBlank="1" showErrorMessage="1" '
            f'errorTitle="Giá trị không hợp lệ" error="Vui lòng chọn trong danh sách." '
            f'sqref="{column}2:{column}1000"><formula1>"{values}"</formula1></dataValidation>')


def generate():
    columns = "".join(
        f'<col min="{i}" max="{i}" width="{width}" customWidth="1" style="{style}"/>'
        for i, (_, width, _, style) in enumerate(HEADERS, 1)
    )
    headers = "".join(cell(f"{chr(64+i)}1", title, style)
                      for i, (title, _, style, _) in enumerate(HEADERS, 1))
    sheet = f'''<worksheet xmlns="{NS}">
      <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <sheetFormatPr defaultRowHeight="22"/><cols>{columns}</cols>
      <sheetData><row r="1" ht="34" customHeight="1">{headers}</row></sheetData>
      <autoFilter ref="A1:M1000"/>
      <dataValidations count="2">
        {validation("K", ["LOW", "MEDIUM", "HIGH", "URGENT"])}
        {validation("L", ["NỘI ĐỊA", "INBOUND", "OUTBOUND"])}
      </dataValidations>
    </worksheet>'''
    guide_rows = [
        (1, 34, [("A1", "SKYLUX  |  HƯỚNG DẪN NHẬP HỒ SƠ", 7)]),
        (3, 26, [("A3", "01  Chuẩn bị dữ liệu", 8)]),
        (4, 28, [("A4", "Nhập mỗi hồ sơ trên một dòng trong sheet Hồ sơ, bắt đầu từ dòng 2.", 9)]),
        (5, 28, [("A5", "Giữ nguyên tên và thứ tự tiêu đề cột. Mã hồ sơ được hệ thống tự tạo.", 9)]),
        (7, 26, [("A7", "02  Thông tin khách hàng", 8)]),
        (8, 28, [("A8", "Điền tên khách hàng, số điện thoại và email. Mã khách hàng lấy theo dữ liệu của bạn.", 9)]),
        (9, 28, [("A9", "Cột số điện thoại và mã khách hàng dùng định dạng văn bản để giữ số 0 đầu.", 9)]),
        (11, 26, [("A11", "03  Phân loại và kiểm tra", 8)]),
        (12, 28, [("A12", "Chọn Loại hình từ danh sách và điền Mảng theo danh mục hệ thống.", 9)]),
        (13, 28, [("A13", "Nhập ngày theo định dạng ngày Excel (dd/mm/yyyy). Lưu file rồi tải lên để xem trước.", 9)]),
    ]
    rows = "".join(
        f'<row r="{r}" ht="{height}" customHeight="1">{"".join(cell(*c) for c in cells)}</row>'
        for r, height, cells in guide_rows
    )
    merges = "".join(f'<mergeCell ref="A{r}:D{r}"/>' for r, _, _ in guide_rows)
    guide = f'''<worksheet xmlns="{NS}"><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>
      <cols><col min="1" max="4" width="29" customWidth="1"/></cols>
      <sheetData>{rows}</sheetData><mergeCells count="{len(guide_rows)}">{merges}</mergeCells></worksheet>'''
    fonts = '''
      <font><sz val="11"/><name val="Calibri"/><color rgb="FF20352E"/></font>
      <font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
      <font><b/><sz val="16"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
      <font><b/><sz val="12"/><name val="Calibri"/><color rgb="FF075D49"/></font>'''
    fills = '''<fill><patternFill patternType="none"/></fill>
      <fill><patternFill patternType="gray125"/></fill>''' + "".join(
        f'<fill><patternFill patternType="solid"><fgColor rgb="{color}"/><bgColor indexed="64"/></patternFill></fill>'
        for color in ["FF075D49", "FF087B64", "FF42675B", "FFE5F2ED"]
    )
    xfs = [
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
        '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
        '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    ]
    for fill in [2, 3, 4]:
        xfs.append(f'<xf numFmtId="0" fontId="1" fillId="{fill}" borderId="0" xfId="0" applyFill="1" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>')
    xfs.extend([
        '<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment vertical="center"/></xf>',
        '<xf numFmtId="0" fontId="3" fillId="5" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment vertical="center"/></xf>',
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment vertical="center"/></xf>',
    ])
    styles = f'''<styleSheet xmlns="{NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
      <fonts count="4">{fonts}</fonts><fills count="6">{fills}</fills>
      <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
      <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
      <cellXfs count="{len(xfs)}">{"".join(xfs)}</cellXfs>
      <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'''
    files = {
        "[Content_Types].xml": '''<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
          <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
          <Default Extension="xml" ContentType="application/xml"/>
          <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
          <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
          <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
          <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
        </Types>''',
        "_rels/.rels": f'<Relationships xmlns="{PKG}"><Relationship Id="rId1" Type="{REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": f'<workbook xmlns="{NS}" xmlns:r="{REL}"><sheets><sheet name="Hồ sơ" sheetId="1" r:id="rId1"/><sheet name="Hướng dẫn" sheetId="2" r:id="rId2"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": f'''<Relationships xmlns="{PKG}">
          <Relationship Id="rId1" Type="{REL}/worksheet" Target="worksheets/sheet1.xml"/>
          <Relationship Id="rId2" Type="{REL}/worksheet" Target="worksheets/sheet2.xml"/>
          <Relationship Id="rId3" Type="{REL}/styles" Target="styles.xml"/></Relationships>''',
        "xl/styles.xml": styles,
        "xl/worksheets/sheet1.xml": sheet,
        "xl/worksheets/sheet2.xml": guide,
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(OUTPUT, "w", ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + content)


if __name__ == "__main__":
    generate()
