'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { App, Upload } from 'antd';
import type { UploadFile } from 'antd/es/upload/interface';
import {
  DeleteOutlined,
  InboxOutlined,
  PaperClipOutlined,
} from '@ant-design/icons';
import {
  ATTACHMENT_ACCEPT_ATTR,
  ATTACHMENT_UPLOAD_LIMITS,
} from '@/types/attachment';
import { formatAttachmentFileSize } from '@/lib/attachment-download';
import { validatePendingAttachments } from '@/lib/attachment-validation';

export interface AttachmentUploadFieldProps {
  value?: File[];
  onChange?: (files: File[]) => void;
  disabled?: boolean;
  maxFiles?: number;
  maxFileSizeBytes?: number;
  maxTotalBytes?: number;
}

export default function AttachmentUploadField({
  value = [],
  onChange,
  disabled = false,
  maxFiles = ATTACHMENT_UPLOAD_LIMITS.maxFiles,
  maxFileSizeBytes = ATTACHMENT_UPLOAD_LIMITS.maxFileSizeBytes,
  maxTotalBytes = ATTACHMENT_UPLOAD_LIMITS.maxTotalBytes,
}: AttachmentUploadFieldProps) {
  const { message } = App.useApp();
  // Keep a mutable ref synced with `value` so multi-file selection events calling
  // `beforeUpload` multiple times in one tick validate against updated batch totals.
  const filesRef = useRef<File[]>(value);
  useEffect(() => {
    filesRef.current = value;
  }, [value]);

  const totalBytes = useMemo(
    () => value.reduce((sum, file) => sum + (file.size || 0), 0),
    [value],
  );

  const uploadFileList: UploadFile[] = useMemo(
    () =>
      value.map((file, idx) => ({
        uid: `${file.name}-${file.size}-${file.lastModified}-${idx}`,
        name: file.name,
        size: file.size,
        status: 'done',
      })),
    [value],
  );

  const handleBeforeUpload = (file: File) => {
    const { nextFiles, errors } = validatePendingAttachments(
      [file],
      filesRef.current,
      { maxFiles, maxFileSizeBytes, maxTotalBytes },
    );

    if (errors.length > 0) {
      message.error(errors[0]);
      return Upload.LIST_IGNORE;
    }

    if (nextFiles.length !== filesRef.current.length) {
      filesRef.current = nextFiles;
      onChange?.(nextFiles);
    }

    return false;
  };

  const handleRemove = (indexToRemove: number) => {
    const nextFiles = filesRef.current.filter((_, idx) => idx !== indexToRemove);
    filesRef.current = nextFiles;
    onChange?.(nextFiles);
  };

  return (
    <div className="space-y-2">
      <Upload.Dragger
        multiple
        accept={ATTACHMENT_ACCEPT_ATTR}
        disabled={disabled}
        fileList={uploadFileList}
        showUploadList={false}
        beforeUpload={(file) => handleBeforeUpload(file as unknown as File)}
        className="rounded-lg border-[var(--color-border)] bg-[var(--color-surface-muted)]"
      >
        <div className="py-1 text-center">
          <InboxOutlined className="text-[24px] text-[var(--color-primary-700)]" />
          <div className="mt-1 text-xs font-medium text-[var(--color-text)]">
            Kéo thả hoặc bấm để chọn tệp báo cáo
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--color-text-muted)]">
            Word (.doc/.docx), PDF, Excel, PowerPoint (.ppt/.pptx), ảnh · Tối đa{' '}
            <span className="font-mono tabular-nums">{maxFiles}</span> tệp,{' '}
            <span className="font-mono tabular-nums">
              {formatAttachmentFileSize(maxFileSizeBytes)}
            </span>
            /tệp, tổng{' '}
            <span className="font-mono tabular-nums">
              {formatAttachmentFileSize(maxTotalBytes)}
            </span>
          </div>
        </div>
      </Upload.Dragger>

      {value.length > 0 && (
        <div className="divide-y divide-[var(--color-divider)] rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)]">
          {value.map((file, idx) => (
            <div
              key={`${file.name}-${file.size}-${idx}`}
              className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs"
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <PaperClipOutlined className="shrink-0 text-[13px] text-[var(--color-text-muted)]" />
                <span className="truncate font-medium text-[var(--color-text)]">
                  {file.name}
                </span>
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--color-text-muted)]">
                  ({formatAttachmentFileSize(file.size)})
                </span>
              </div>
              <button
                type="button"
                aria-label={`Xóa tệp ${file.name}`}
                disabled={disabled}
                onClick={() => handleRemove(idx)}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)] disabled:opacity-50"
              >
                <DeleteOutlined className="text-[14px]" />
              </button>
            </div>
          ))}
          <div className="flex items-center justify-between px-3 py-1 text-[11px] text-[var(--color-text-muted)]">
            <span>Đã chọn</span>
            <span className="font-mono tabular-nums">
              {value.length}/{maxFiles} tệp · {formatAttachmentFileSize(totalBytes)} /{' '}
              {formatAttachmentFileSize(maxTotalBytes)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
