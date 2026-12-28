export type UploadPolicy = 'document' | 'import' | 'attachment';

export interface UploadPolicyConfigEntry {
  readonly maxFileSizeBytes: number;
  readonly maxFileSizeLabel: string;
  readonly allowedExtensions: readonly string[];
}

export const IMPORT_EXTENSIONS = ['.xlsx', '.xls', '.csv'] as const;

export const DOCUMENT_AND_ATTACHMENT_EXTENSIONS = [
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.pdf',
  '.xlsx',
  '.xls',
  '.csv',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
] as const;

export const UPLOAD_POLICY_CONFIG: Record<
  UploadPolicy,
  UploadPolicyConfigEntry
> = {
  import: {
    maxFileSizeBytes: 10 * 1024 * 1024, // 10 MB
    maxFileSizeLabel: '10 MB',
    allowedExtensions: IMPORT_EXTENSIONS,
  },
  document: {
    maxFileSizeBytes: 50 * 1024 * 1024, // 50 MB
    maxFileSizeLabel: '50 MB',
    allowedExtensions: DOCUMENT_AND_ATTACHMENT_EXTENSIONS,
  },
  attachment: {
    maxFileSizeBytes: 10 * 1024 * 1024, // 10 MB
    maxFileSizeLabel: '10 MB',
    allowedExtensions: DOCUMENT_AND_ATTACHMENT_EXTENSIONS,
  },
};

export const ATTACHMENT_UPLOAD_LIMITS = {
  maxFiles: 5,
  maxFileSizeBytes: UPLOAD_POLICY_CONFIG.attachment.maxFileSizeBytes,
  maxTotalBytes: 25 * 1024 * 1024, // 25 MB cumulative request payload
} as const;
