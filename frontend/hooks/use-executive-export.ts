'use client';

import { useState } from 'react';
import { App } from 'antd';
import { downloadNamedReport, showPdfPreview } from '@/lib/report-download';
import { useAuthStore } from '@/lib/stores/auth-store';

export type ExecutiveExportFormat = 'PDF' | 'XLSX';

export interface UseExecutiveExportActionOptions {
  periodKey: string;
  isLoadingData: boolean;
  hasDataError: boolean;
  loadingTooltip: string;
  errorToastMessage: string;
  messageKeyPrefix: string;
  pdfSuccessMessage: string;
  excelSuccessMessage: string;
  getFilename: (format: ExecutiveExportFormat) => string;
  generateBlob: (format: ExecutiveExportFormat) => Promise<Blob>;
}

/**
 * Shared client-side export lifecycle for the Reporting Hub (`/reports` and `/revenue`):
 * enforces `report.export` permission, loading/error guards, secure PDF preview (`opener = null`),
 * filter/period-scoped quick PDF re-download, and consistent toast feedback.
 */
export function useExecutiveExportAction(options: UseExecutiveExportActionOptions) {
  const { message } = App.useApp();
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const canExportReports = hasPermission('report.export');

  const [exportingFormat, setExportingFormat] = useState<ExecutiveExportFormat | null>(null);
  const [lastPdf, setLastPdf] = useState<{
    blob: Blob;
    filename: string;
    periodKey: string;
  } | null>(null);

  const handleExport = async (format: ExecutiveExportFormat) => {
    if (exportingFormat || options.isLoadingData) return;
    if (!canExportReports) {
      message.warning('Bạn không có quyền xuất báo cáo');
      return;
    }
    if (options.hasDataError) {
      message.error(options.errorToastMessage);
      return;
    }

    let preview: Window | null = null;
    if (format === 'PDF') {
      preview = window.open('', '_blank');
      if (!preview) {
        message.warning('Vui lòng cho phép mở cửa sổ mới để xem PDF');
        return;
      }
      preview.document.write(
        '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Báo cáo PDF</title><body style="font:16px Arial;padding:32px">Đang tạo báo cáo PDF…</body></html>',
      );
      preview.document.close();
      preview.opener = null;
    }

    const messageKey = `${options.messageKeyPrefix}-${format.toLowerCase()}`;
    const label = format === 'PDF' ? 'PDF' : 'Excel';
    const filename = options.getFilename(format);
    setExportingFormat(format);
    message.loading({ content: `Đang chuẩn bị xuất file ${label}...`, key: messageKey });

    try {
      const blob = await options.generateBlob(format);

      if (format === 'PDF') {
        setLastPdf({ blob, filename, periodKey: options.periodKey });
        if (preview && !preview.closed) {
          showPdfPreview(preview, blob);
          message.success({ content: options.pdfSuccessMessage, key: messageKey });
        } else {
          message.success({
            content: 'Đã tạo xong PDF. Nhấn "Tải PDF đã xuất" để tải về.',
            key: messageKey,
          });
        }
      } else {
        downloadNamedReport(blob, filename);
        message.success({ content: options.excelSuccessMessage, key: messageKey });
      }
    } catch (error: unknown) {
      if (preview && !preview.closed) preview.close();
      const errorMessage =
        (error instanceof Error ? error.message : null) ||
        `Không thể xuất báo cáo ${label}`;
      message.error({ content: errorMessage, key: messageKey });
    } finally {
      setExportingFormat(null);
    }
  };

  const disabledReason = !canExportReports
    ? 'Bạn không có quyền xuất báo cáo'
    : options.hasDataError
      ? 'Dữ liệu chưa tải đầy đủ'
      : options.isLoadingData
        ? options.loadingTooltip
        : undefined;

  const isDisabled =
    !canExportReports ||
    Boolean(exportingFormat) ||
    options.isLoadingData ||
    options.hasDataError;

  const activeLastPdf =
    lastPdf && lastPdf.periodKey === options.periodKey && canExportReports
      ? lastPdf
      : null;

  return {
    exportingFormat,
    isDisabled,
    disabledReason,
    activeLastPdf,
    handleExportPdf: () => handleExport('PDF'),
    handleExportExcel: () => handleExport('XLSX'),
    handleDownloadLastPdf: activeLastPdf
      ? () => downloadNamedReport(activeLastPdf.blob, activeLastPdf.filename)
      : undefined,
  };
}
