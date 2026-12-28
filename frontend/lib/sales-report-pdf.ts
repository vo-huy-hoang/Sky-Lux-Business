import type { SalesReport, SalesReportRow } from '@/services/dossiers.service';

const money = (amount: number) =>
  `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(amount)} đ`;

const date = (value: string) => {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? '—'
    : new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(parsed);
};

export function buildSalesReportPdf(report: SalesReport, logo: string, month?: string) {
  const period = month
    ? `THÁNG ${month.slice(5, 7)}/NĂM ${month.slice(0, 4)}`
    : 'TẤT CẢ THỜI GIAN';
  const director = report.directorName?.trim();
  const directorName = director?.toLocaleLowerCase('vi-VN') === 'super administrator'
    ? 'Nguyễn Viết Trãi'
    : director || '';
  const headers = [
    'Mã hồ sơ', 'Khách hàng', 'Sales', 'Ngày duyệt',
    'Doanh thu', 'Chi phí', 'Lợi nhuận', 'Còn phải thu',
  ];
  const total = report.rows.reduce(
    (sum, row) => ({
      revenue: sum.revenue + row.revenue,
      cost: sum.cost + row.cost,
      profit: sum.profit + row.profit,
      receivable: sum.receivable + row.receivable,
    }),
    { revenue: 0, cost: 0, profit: 0, receivable: 0 },
  );
  const numericCells = (row: Pick<SalesReportRow, 'revenue' | 'cost' | 'profit' | 'receivable'>) =>
    [row.revenue, row.cost, row.profit, row.receivable].map((value) => ({
      text: money(value),
      alignment: 'right',
    }));
  const body: unknown[][] = [
    headers.map((text) => ({ text, bold: true, alignment: 'center', fillColor: '#e8efec' })),
    ...report.rows.map((row) => [
      { text: row.code, color: '#075d4b' },
      row.customerName,
      report.salesName,
      { text: date(row.approvedAt), alignment: 'center' },
      ...numericCells(row),
    ]),
    [
      { text: 'TỔNG (Doanh thu / Chi phí / Lợi nhuận / Còn phải thu)', colSpan: 4, bold: true, alignment: 'center', fillColor: '#f7e5ce' },
      '', '', '',
      ...numericCells(total).map((cell) => ({ ...cell, bold: true, fillColor: '#f7e5ce' })),
    ],
  ];
  return {
    info: { title: 'BÁO CÁO KẾT QUẢ KINH DOANH - ' + report.salesName, author: report.salesName },
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [30, 30, 30, 35],
    defaultStyle: { font: 'Roboto', fontSize: 9, color: '#17211e' },
    content: [
      {
        columns: [
          logo ? { image: logo, fit: [135, 50], width: 150 } : { text: 'SKYLUX', bold: true, width: 150 },
          {
            width: '*',
            stack: [
              { text: `BÁO CÁO KẾT QUẢ KINH DOANH ${period}`, bold: true, fontSize: 15, alignment: 'center' },
              { text: `NHÂN VIÊN: ${report.salesName.toLocaleUpperCase('vi-VN')}`, bold: true, fontSize: 11, alignment: 'center', margin: [0, 5, 0, 0] },
            ],
          },
        ],
        margin: [0, 0, 0, 16],
      },
      {
        table: {
          headerRows: 1,
          widths: [104, '*', 82, 57, 84, 84, 84, 92],
          body,
        },
        layout: {
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
          hLineColor: () => '#708079',
          vLineColor: () => '#708079',
          paddingLeft: () => 4,
          paddingRight: () => 4,
          paddingTop: () => 5,
          paddingBottom: () => 5,
        },
      },
      {
        table: {
          widths: ['*', 140, '*'],
          dontBreakRows: true,
          body: [[
            { stack: [
              { text: 'Xác nhận của Giám đốc', bold: true },
              { text: directorName, bold: true, margin: [0, 48, 0, 0] },
            ], alignment: 'center' },
            '',
            { stack: [
              { text: 'Người lập báo cáo', bold: true },
              { text: report.salesName, bold: true, margin: [0, 48, 0, 0] },
            ], alignment: 'center' },
          ]],
        },
        layout: 'noBorders',
        margin: [0, 24, 0, 0],
      },
    ],
    footer: (page: number, pages: number) => ({
      text: `${page} / ${pages}`, alignment: 'right', fontSize: 8,
      margin: [0, 8, 30, 0], color: '#64716c',
    }),
  };
}
