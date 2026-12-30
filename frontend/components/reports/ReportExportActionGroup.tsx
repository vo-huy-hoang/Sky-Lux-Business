'use client';

import React from 'react';
import { Button } from 'antd';
import {
  DownloadOutlined,
  FileExcelOutlined,
  FilePdfOutlined,
} from '@ant-design/icons';

export interface ReportExportActionGroupProps {
  onExportPdf: () => void;
  onExportExcel: () => void;
  pdfLoading?: boolean;
  excelLoading?: boolean;
  pdfDisabled?: boolean;
  excelDisabled?: boolean;
  pdfTitle?: string;
  excelTitle?: string;
  lastPdf?: { blob: Blob; filename: string } | null;
  onDownloadLastPdf?: () => void;
  className?: string;
}

/**
 * Unified PDF & Excel export button group shared across the Reporting Hub (`/reports` and `/revenue`):
 * - Consistent order: [Tải PDF đã xuất (optional)] -> [Xuất PDF (outline green)] -> [Xuất Excel (solid dark green)]
 * - Consistent 36px height (`!h-9`), rounded-lg, 14px semibold typography, and semantic CSS variables.
 */
export function ReportExportActionGroup({
  onExportPdf,
  onExportExcel,
  pdfLoading = false,
  excelLoading = false,
  pdfDisabled = false,
  excelDisabled = false,
  pdfTitle,
  excelTitle,
  lastPdf,
  onDownloadLastPdf,
  className = '',
}: ReportExportActionGroupProps) {
  return (
    <div className={`flex shrink-0 flex-wrap items-center justify-end gap-2.5 ${className}`.trim()}>
      {lastPdf && onDownloadLastPdf && (
        <Button
          icon={<DownloadOutlined />}
          onClick={onDownloadLastPdf}
          title={lastPdf.filename}
          className="!h-9 !rounded-lg !border-[var(--color-border)] !bg-[var(--color-surface)] !px-3.5 !text-sm !font-semibold !text-[var(--color-text)] hover:!border-[var(--color-primary-600)] hover:!text-[var(--color-primary-600)]"
        >
          Tải PDF đã xuất
        </Button>
      )}
      <Button
        icon={<FilePdfOutlined />}
        onClick={onExportPdf}
        loading={pdfLoading}
        disabled={pdfDisabled}
        aria-busy={pdfLoading}
        title={pdfTitle}
        className="!h-9 !rounded-lg !border-[var(--color-primary-600)] !bg-[var(--color-surface)] !px-3.5 !text-sm !font-semibold !text-[var(--color-primary-600)] hover:!bg-[var(--color-primary-soft)] disabled:!opacity-55"
      >
        {pdfLoading ? 'Đang xuất PDF...' : 'Xuất PDF'}
      </Button>
      <Button
        icon={<FileExcelOutlined />}
        onClick={onExportExcel}
        loading={excelLoading}
        disabled={excelDisabled}
        aria-busy={excelLoading}
        title={excelTitle}
        className="!h-9 !rounded-lg !border-[var(--color-primary-900)] !bg-[var(--color-primary-900)] !px-3.5 !text-sm !font-semibold !text-white hover:!border-[var(--color-primary-950)] hover:!bg-[var(--color-primary-950)] disabled:!opacity-55"
      >
        {excelLoading ? 'Đang xuất Excel...' : 'Xuất Excel'}
      </Button>
    </div>
  );
}
