import type { DossierItem } from '@/types/dossier';
import type { EstimateItem } from '@/types/estimate';

const COLORS = {
  emerald: '#00382a',
  green: '#08664d',
  gold: '#d3a11b',
  ink: '#17211e',
  muted: '#64716c',
  border: '#d7e2dc',
  soft: '#f3f7f5',
  white: '#ffffff',
};

const statusLabels: Record<string, string> = {
  DRAFT: 'Bản nháp',
  SUBMITTED: 'Đã gửi duyệt',
  IN_REVIEW: 'Đang xét duyệt',
  NEED_CHANGES: 'Cần chỉnh sửa',
  APPROVED: 'Đã duyệt',
  COMPLETED: 'Hoàn thành',
  LOCKED: 'Đã khóa',
  REJECTED: 'Từ chối',
  EDITING: 'Đang chỉnh sửa',
  SUPERSEDED: 'Đã thay thế',
};

type PdfLine = {
  description?: string;
  quantity?: number;
  unit?: { name?: string; code?: string };
  unitPrice?: number;
  supplier?: { name?: string; displayName?: string; code?: string };
  categoryTitle?: string;
  grossAmount?: number;
};

const formatDate = (value?: string | null): string => {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(parsed);
};

const formatMoney = (value: unknown): string => {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(amount)} đ`
    : '—';
};

const statusLabel = (value?: string): string =>
  value ? statusLabels[value] || value : '—';

export async function loadDossierPdfLogo(logoUrl?: string): Promise<string> {
  try {
    const source = logoUrl || '/logo/logo.png?v=2';
    if (/^data:image\/(png|jpeg);base64,/i.test(source)) return source;
    const response = await fetch(source, { cache: 'no-store' });
    if (!response.ok) throw new Error('Không tải được logo tổ chức');
    const blob = await response.blob();
    if (!['image/png', 'image/jpeg'].includes(blob.type)) {
      throw new Error('Logo PDF phải là ảnh PNG hoặc JPEG');
    }
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === 'string'
        ? resolve(reader.result) : reject(new Error('Không đọc được logo tổ chức'));
      reader.onerror = () => reject(new Error('Không đọc được logo tổ chức'));
      reader.readAsDataURL(blob);
    });
  } catch {
    throw new Error('Không tải được logo PNG hoặc JPEG của tổ chức để xuất PDF');
  }
}

function detailItem(label: string, value?: unknown) {
  const text = value === undefined || value === null || value === '' ? '—' : String(value);
  return {
    stack: [
      { text: label.toLocaleUpperCase('vi-VN'), fontSize: 7, bold: true, color: COLORS.muted, characterSpacing: 0.35, margin: [0, 0, 0, 3] },
      { text, fontSize: 9, color: COLORS.ink, bold: true, lineHeight: 1.2 },
    ],
    margin: [0, 3, 0, 8],
  };
}

function sectionHeading(number: string, title: string, detail?: string) {
  return {
    columns: [
      { width: 26, text: number, color: COLORS.gold, bold: true, fontSize: 8, margin: [0, 2, 0, 0] },
      { width: '*', text: title, color: COLORS.emerald, bold: true, fontSize: 12 },
      ...(detail
        ? [{ width: 'auto', text: detail, color: COLORS.muted, fontSize: 8, alignment: 'right' }]
        : []),
    ],
    margin: [0, 15, 0, 7],
  };
}

function lineTable(lines: PdfLine[], includeSupplier: boolean) {
  const headers = includeSupplier
    ? ['Dịch vụ / chi phí', 'Nhà cung cấp', 'SL', 'Đơn giá', 'Thành tiền']
    : ['Dịch vụ / hạng mục', 'SL', 'Đơn giá', 'Thành tiền'];
  const body: unknown[][] = [
    headers.map((text, index) => ({
      text,
      bold: true,
      fontSize: 7.5,
      color: COLORS.emerald,
      fillColor: COLORS.soft,
      alignment: index === 0 || (includeSupplier && index === 1) ? 'left' : 'right',
      margin: [0, 2, 0, 2],
    })),
  ];

  if (!lines.length) {
    body.push([
      { text: 'Chưa có dữ liệu', color: COLORS.muted, colSpan: headers.length, margin: [0, 3, 0, 3] },
      ...Array.from({ length: headers.length - 1 }, () => ''),
    ]);
  } else {
    for (const line of lines) {
      const quantity = Number(line.quantity || 0);
      const unit = line.unit?.name || line.unit?.code || '';
      const row: unknown[] = [{ text: line.description || '—', color: COLORS.ink }];
      if (includeSupplier) {
        row.push(line.supplier?.name || line.supplier?.displayName || '—');
      }
      row.push(
        { text: `${quantity}${unit ? ` ${unit}` : ''}`, alignment: 'right', color: COLORS.ink },
        { text: formatMoney(line.unitPrice), alignment: 'right', color: COLORS.muted },
        { text: formatMoney(line.grossAmount), alignment: 'right', bold: true, color: COLORS.ink },
      );
      body.push(row);
    }
  }

  return {
    table: {
      headerRows: 1,
      widths: includeSupplier
        ? ['*', '*', 'auto', 'auto', 'auto']
        : ['*', 'auto', 'auto', 'auto'],
      body,
    },
    layout: {
      hLineWidth: (index: number) => (index === 0 || index === 1 ? 0.7 : 0.35),
      vLineWidth: () => 0,
      hLineColor: () => COLORS.border,
      paddingLeft: () => 5,
      paddingRight: () => 5,
      paddingTop: () => 5,
      paddingBottom: () => 5,
    },
    margin: [0, 0, 0, 5],
  };
}

function summaryMetric(label: string, value: string, highlighted = false) {
  return {
    stack: [
      { text: label.toLocaleUpperCase('vi-VN'), fontSize: 7, bold: true, color: '#d5e3dd', characterSpacing: 0.45, margin: [0, 0, 0, 6] },
      { text: value, fontSize: 13, bold: true, color: highlighted ? '#f2cf65' : COLORS.white },
    ],
    fillColor: COLORS.emerald,
    margin: [0, 0, 0, 0],
  };
}

export function buildDossierPdfDefinition(
  dossier: Partial<DossierItem>,
  estimate: EstimateItem,
  logoDataUrl?: string,
  signatures?: { directorName?: string; preparerName?: string },
) {
  const code = dossier.displayCode || dossier.code || 'Hồ sơ';
  const directorName = signatures?.directorName?.trim();
  const directorSignatureName = directorName?.toLocaleLowerCase('vi-VN') === 'super administrator'
    ? 'Nguyễn Viết Trãi'
    : directorName || '';
  const logoBlock = logoDataUrl
    ? { image: logoDataUrl, fit: [150, 48], alignment: 'left' }
    : { text: 'OPTRIP', fontSize: 19, bold: true, color: COLORS.emerald };
  const detailRows = [
    [detailItem('Khách hàng', dossier.customer?.displayName || dossier.customerName), detailItem('Trạng thái hồ sơ', statusLabel(dossier.status))],
    [detailItem('Hành trình', dossier.route), detailItem('Thời gian', `${formatDate(dossier.startDate)} – ${formatDate(dossier.endDate)}`)],
    [detailItem('Sales phụ trách', dossier.salesUser?.fullName), detailItem('Điều hành phụ trách', dossier.operatorUser?.fullName)],
    [detailItem('Mảng kinh doanh', dossier.businessLineName || dossier.businessLine?.name), detailItem('Loại hình', dossier.marketTypeName || dossier.marketType?.name)],
    [detailItem('Điện thoại khách hàng', dossier.customer?.phone), detailItem('Email khách hàng', dossier.customer?.email)],
  ];
  const content: unknown[] = [
    {
      columns: [
        { width: '*', stack: [logoBlock, { text: 'TRAVEL OPERATIONS PLATFORM', fontSize: 6.5, bold: true, color: COLORS.muted, characterSpacing: 0.75, margin: [1, 4, 0, 0] }] },
        {
          width: 220,
          stack: [
            { text: 'HỒ SƠ TOUR', fontSize: 7, bold: true, color: COLORS.muted, characterSpacing: 1.2, alignment: 'right' },
            { text: code, fontSize: 15, bold: true, color: COLORS.emerald, alignment: 'right', margin: [0, 4, 0, 3] },
            { text: statusLabel(dossier.status).toLocaleUpperCase('vi-VN'), fontSize: 7, bold: true, color: COLORS.green, alignment: 'right', characterSpacing: 0.5 },
          ],
        },
      ],
      columnGap: 20,
      margin: [0, 0, 0, 12],
    },
    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1.5, lineColor: COLORS.green }] },
    {
      columns: [
        {
          width: '*',
          stack: [
            { text: 'HÀNH TRÌNH', fontSize: 7, bold: true, color: COLORS.muted, characterSpacing: 0.6 },
            { text: dossier.route || 'Chưa cập nhật hành trình', fontSize: 13, bold: true, color: COLORS.ink, margin: [0, 4, 0, 0] },
          ],
        },
        {
          width: 160,
          stack: [
            { text: 'NGÀY KHỞI HÀNH', fontSize: 7, bold: true, color: COLORS.muted, alignment: 'right', characterSpacing: 0.5 },
            { text: formatDate(dossier.startDate), fontSize: 10, bold: true, color: COLORS.ink, alignment: 'right', margin: [0, 4, 0, 0] },
          ],
        },
      ],
      columnGap: 14,
      margin: [0, 12, 0, 4],
    },
    sectionHeading('01', 'Thông tin hồ sơ'),
  ];

  detailRows.forEach(([left, right]) => {
    content.push({ columns: [{ width: '*', ...left }, { width: '*', ...right }], columnGap: 24 });
  });

  content.push(
    sectionHeading('02', 'Dự toán', `Duyệt ${formatDate(estimate.approvedAt)}`),
    {
      columns: [
        detailItem('Trạng thái dự toán', statusLabel(estimate.status)),
        detailItem('Tiền tệ', estimate.currency || 'VND'),
        detailItem('Ngày tạo dự toán', formatDate(estimate.createdAt)),
      ],
      columnGap: 20,
      margin: [0, 0, 0, 2],
    },
    {
      table: {
        widths: ['*', '*', '*'],
        body: [[
          summaryMetric('Tổng doanh thu', formatMoney(estimate.totalRevenue)),
          summaryMetric('Tổng chi phí', formatMoney(estimate.totalCost)),
          summaryMetric('Lợi nhuận dự kiến', formatMoney(estimate.totalProfit), true),
        ]],
      },
      layout: {
        hLineWidth: () => 0,
        vLineWidth: (index: number) => (index === 1 || index === 2 ? 0.5 : 0),
        vLineColor: () => '#315b4e',
        paddingLeft: () => 12,
        paddingRight: () => 12,
        paddingTop: () => 10,
        paddingBottom: () => 10,
      },
      margin: [0, 4, 0, 8],
    },
    sectionHeading('03', 'Doanh thu', `${estimate.revenueLines?.length || 0} hạng mục`),
    lineTable(estimate.revenueLines || [], false),
    sectionHeading('04', 'Chi phí', `${estimate.costLines?.length || 0} hạng mục`),
    lineTable(estimate.costLines || [], true),
    {
      columns: [
        { width: '*', text: `Ngày ghi nhận doanh thu: ${formatDate(dossier.revenueRecognitionDate)}`, fontSize: 8, color: COLORS.muted },
        { width: 'auto', text: `Mã hệ thống: ${dossier.code || code}`, fontSize: 8, color: COLORS.muted, alignment: 'right' },
      ],
      margin: [0, 12, 0, 0],
    },
    {
      table: {
        widths: ['*', '*', '*', '*'],
        dontBreakRows: true,
        body: [[
          { stack: [
            { text: 'Giám đốc', bold: true, alignment: 'center', margin: [0, 0, 0, 48] },
            { text: directorSignatureName, bold: true, alignment: 'center' },
          ] },
          { text: '', colSpan: 2 },
          '',
          { stack: [
            { text: 'Người lập', bold: true, alignment: 'center', margin: [0, 0, 0, 48] },
            { text: signatures?.preparerName || '', bold: true, alignment: 'center' },
          ] },
        ]],
      },
      layout: 'noBorders',
      margin: [0, 24, 0, 0],
    },
  );

  return {
    pageSize: 'A4',
    pageMargins: [40, 38, 40, 44],
    info: { title: `${code}.pdf`, subject: 'Hồ sơ tour và dự toán' },
    defaultStyle: { font: 'Roboto', fontSize: 8.5, color: COLORS.ink },
    styles: {},
    content,
    footer: (currentPage: number, pageCount: number) => ({
      stack: [
        { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: COLORS.border }], margin: [0, 0, 0, 5] },
        {
          columns: [
            { text: 'SKY LUX CRM', fontSize: 7, bold: true, color: COLORS.green, characterSpacing: 0.55 },
            { text: `${code}  ·  ${currentPage}/${pageCount}`, fontSize: 7, color: COLORS.muted, alignment: 'right' },
          ],
        },
      ],
      margin: [40, 12, 40, 0],
    }),
  };
}
