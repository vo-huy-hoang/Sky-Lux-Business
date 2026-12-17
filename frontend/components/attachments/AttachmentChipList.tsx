'use client';

import React from 'react';
import {
  DeleteOutlined,
  DownloadOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FileOutlined,
  FilePdfOutlined,
  FilePptOutlined,
  FileWordOutlined,
  LoadingOutlined,
} from '@ant-design/icons';
import { AttachmentSummary } from '@/types/attachment';
import { formatAttachmentFileSize } from '@/lib/attachment-download';

export interface AttachmentChipListProps {
  attachments?: AttachmentSummary[];
  onDownload?: (attachment: AttachmentSummary) => void | Promise<void>;
  onDelete?: (attachment: AttachmentSummary) => void | Promise<void>;
  downloadingId?: string | null;
  deletingId?: string | null;
  compact?: boolean;
}

function getAttachmentIcon(mimeType = '', originalName = '') {
  const lowerMime = mimeType.toLowerCase();
  const lowerName = originalName.toLowerCase();

  if (lowerMime.includes('pdf') || lowerName.endsWith('.pdf')) {
    return <FilePdfOutlined className="text-[14px] text-[var(--color-danger)]" />;
  }
  if (
    lowerMime.includes('presentation') ||
    lowerMime.includes('powerpoint') ||
    lowerName.endsWith('.ppt') ||
    lowerName.endsWith('.pptx')
  ) {
    return <FilePptOutlined className="text-[14px] text-[var(--color-warning)]" />;
  }
  if (
    lowerMime.includes('spreadsheet') ||
    lowerMime.includes('excel') ||
    lowerMime.includes('csv') ||
    lowerName.endsWith('.xlsx') ||
    lowerName.endsWith('.xls') ||
    lowerName.endsWith('.csv')
  ) {
    return <FileExcelOutlined className="text-[14px] text-[var(--color-success)]" />;
  }
  if (
    lowerMime.includes('word') ||
    lowerMime.includes('msword') ||
    lowerName.endsWith('.docx') ||
    lowerName.endsWith('.doc')
  ) {
    return <FileWordOutlined className="text-[14px] text-[var(--color-primary-700)]" />;
  }
  if (
    lowerMime.startsWith('image/') ||
    lowerName.endsWith('.png') ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.webp') ||
    lowerName.endsWith('.gif')
  ) {
    return <FileImageOutlined className="text-[14px] text-[var(--color-primary-700)]" />;
  }
  return <FileOutlined className="text-[14px] text-[var(--color-text-muted)]" />;
}

export default function AttachmentChipList({
  attachments,
  onDownload,
  onDelete,
  downloadingId,
  deletingId,
  compact = false,
}: AttachmentChipListProps) {
  if (!attachments || attachments.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {attachments.map((item) => {
        const isDownloading = downloadingId === item.id;
        const isDeleting = deletingId === item.id;
        return (
          <div
            key={item.id}
            className={`inline-flex max-w-full items-center gap-1.5 rounded-md border border-[var(--color-border)] bg-[var(--color-surface-muted)] ${
              compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
            }`}
          >
            <button
              type="button"
              onClick={() => onDownload?.(item)}
              disabled={isDownloading}
              aria-label={`Tải xuống ${item.originalName}`}
              title={`Tải xuống ${item.originalName}`}
              className="inline-flex min-w-0 items-center gap-1.5 text-left text-[var(--color-text)] transition-colors hover:text-[var(--color-primary-700)] disabled:opacity-60"
            >
              {isDownloading ? (
                <LoadingOutlined className="shrink-0 text-[14px] text-[var(--color-primary-700)]" />
              ) : (
                <span className="shrink-0">
                  {getAttachmentIcon(item.mimeType, item.originalName)}
                </span>
              )}
              <span className="max-w-[180px] truncate font-medium">
                {item.originalName}
              </span>
              <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--color-text-muted)]">
                {formatAttachmentFileSize(item.fileSize)}
              </span>
              <DownloadOutlined className="shrink-0 text-[14px] text-[var(--color-text-muted)]" />
            </button>

            {onDelete && (
              <button
                type="button"
                aria-label={`Xóa tệp ${item.originalName}`}
                disabled={isDeleting}
                onClick={() => onDelete(item)}
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-danger)] disabled:opacity-50"
              >
                {isDeleting ? (
                  <LoadingOutlined className="text-[14px]" />
                ) : (
                  <DeleteOutlined className="text-[14px]" />
                )}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
