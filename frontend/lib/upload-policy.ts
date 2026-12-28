export type UploadPolicyKey = 'import' | 'document' | 'attachment';

const DOCUMENT_AND_ATTACHMENT_EXTENSIONS = [
  '.doc',
  '.docx',
  '.pdf',
  '.xls',
  '.xlsx',
  '.csv',
  '.ppt',
  '.pptx',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
] as const;

const IMPORT_EXTENSIONS = ['.xlsx', '.xls', '.csv'] as const;

export const UPLOAD_POLICY_CONFIG = {
  import: {
    maxFileSizeMb: 10,
    maxFileSizeBytes: 10 * 1024 * 1024,
    extensions: IMPORT_EXTENSIONS,
    accept: IMPORT_EXTENSIONS.join(','),
  },
  document: {
    maxFileSizeMb: 50,
    maxFileSizeBytes: 50 * 1024 * 1024,
    extensions: DOCUMENT_AND_ATTACHMENT_EXTENSIONS,
    accept: DOCUMENT_AND_ATTACHMENT_EXTENSIONS.join(','),
  },
  attachment: {
    maxFiles: 5,
    maxFileSizeMb: 10,
    maxFileSizeBytes: 10 * 1024 * 1024,
    maxTotalBytes: 25 * 1024 * 1024,
    multipartTimeoutMs: 90_000,
    extensions: DOCUMENT_AND_ATTACHMENT_EXTENSIONS,
    accept: DOCUMENT_AND_ATTACHMENT_EXTENSIONS.join(','),
  },
} as const;

export function isFileWithinPolicySize(
  file: { size: number },
  policy: UploadPolicyKey,
): boolean {
  return file.size <= UPLOAD_POLICY_CONFIG[policy].maxFileSizeBytes;
}
