import type { ReportType } from '@/types/report';

const filePart = (value: string) => value
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/Đ/g, 'D').replace(/đ/g, 'd')
  .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

export function salesReportFilename(salesName?: string | null, month?: string): string {
  const period = month ? 'Thang-' + month : 'Tat-ca-thoi-gian';
  return 'Bao-cao-ket-qua-kinh-doanh_' + (filePart(salesName || '') || 'Sales') + '_' + period + '.pdf';
}

export function revenueOverviewFilename(month: string, format: 'PDF' | 'XLSX'): string {
  const period = filePart(month) || 'Ky-hien-tai';
  return 'Phan-tich-doanh-thu-chi-phi_Thang-' + period + '.' + format.toLowerCase();
}

export function reportFilename(type: ReportType, start: string, end: string, format: 'PDF' | 'XLSX' | 'CSV'): string {
  const labels: Record<ReportType, string> = {
    revenue: 'Bao-cao-doanh-thu',
    'sales-performance': 'Bao-cao-hieu-suat-sales',
    customer: 'Bao-cao-khach-hang',
    supplier: 'Bao-cao-nha-cung-cap',
  };
  return labels[type] + '_' + filePart(start) + '-' + filePart(end) + '.' + format.toLowerCase();
}

export function showPdfPreview(preview: Window, blob: Blob) {
  const url = URL.createObjectURL(blob);
  preview.location.replace(url);
  const cleanup = window.setInterval(() => {
    if (preview.closed) {
      URL.revokeObjectURL(url);
      window.clearInterval(cleanup);
    }
  }, 1500);
}

export function downloadNamedReport(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
