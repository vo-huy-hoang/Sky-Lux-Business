import {
  ATTACHMENT_ALLOWED_EXTENSIONS,
  ATTACHMENT_UPLOAD_LIMITS,
} from '@/types/attachment';
import { formatAttachmentFileSize } from '@/lib/attachment-download';

const ALLOWED_EXTENSION_SET = new Set<string>(ATTACHMENT_ALLOWED_EXTENSIONS);

export interface AttachmentValidationLimits {
  maxFiles?: number;
  maxFileSizeBytes?: number;
  maxTotalBytes?: number;
}

export interface AttachmentValidationResult {
  nextFiles: File[];
  errors: string[];
}

export function getAttachmentExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf('.');
  return dotIndex >= 0 ? fileName.slice(dotIndex).toLowerCase() : '';
}

export function validatePendingAttachments(
  incomingFiles: File[],
  existingFiles: File[],
  limits?: AttachmentValidationLimits,
): AttachmentValidationResult {
  const maxFiles = limits?.maxFiles ?? ATTACHMENT_UPLOAD_LIMITS.maxFiles;
  const maxFileSizeBytes =
    limits?.maxFileSizeBytes ?? ATTACHMENT_UPLOAD_LIMITS.maxFileSizeBytes;
  const maxTotalBytes =
    limits?.maxTotalBytes ?? ATTACHMENT_UPLOAD_LIMITS.maxTotalBytes;

  let nextFiles = [...existingFiles];
  let currentTotal = nextFiles.reduce((sum, item) => sum + (item.size || 0), 0);
  const errors: string[] = [];

  for (const file of incomingFiles) {
    const ext = getAttachmentExtension(file.name);
    if (!ext || !ALLOWED_EXTENSION_SET.has(ext)) {
      errors.push(
        `Định dạng tệp "${file.name}" không được hỗ trợ. Chỉ nhận Word, PDF, Excel, PowerPoint hoặc ảnh.`,
      );
      continue;
    }

    if (file.size <= 0) {
      errors.push(`Tệp "${file.name}" đang rỗng và không thể tải lên.`);
      continue;
    }

    if (file.size > maxFileSizeBytes) {
      errors.push(
        `Tệp "${file.name}" vượt quá giới hạn ${formatAttachmentFileSize(maxFileSizeBytes)} mỗi tệp.`,
      );
      continue;
    }

    if (nextFiles.length >= maxFiles) {
      errors.push(`Chỉ được đính kèm tối đa ${maxFiles} tệp trong một lần gửi.`);
      continue;
    }

    if (currentTotal + file.size > maxTotalBytes) {
      errors.push(
        `Tổng dung lượng tệp đính kèm không được vượt quá ${formatAttachmentFileSize(maxTotalBytes)} mỗi lần gửi.`,
      );
      continue;
    }

    const duplicate = nextFiles.some(
      (existing) =>
        existing.name === file.name &&
        existing.size === file.size &&
        existing.lastModified === file.lastModified,
    );
    if (!duplicate) {
      nextFiles = [...nextFiles, file];
      currentTotal += file.size;
    }
  }

  return { nextFiles, errors };
}
