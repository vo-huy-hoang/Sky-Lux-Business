export type UploadPolicyKey = 'import' | 'chat' | 'document' | 'attachment';

const CHAT_AND_DOCUMENT_EXTENSIONS = [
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
  chat: {
    maxFileSizeMb: 15,
    maxFileSizeBytes: 15 * 1024 * 1024,
    extensions: CHAT_AND_DOCUMENT_EXTENSIONS,
    accept: CHAT_AND_DOCUMENT_EXTENSIONS.join(','),
  },
  document: {
    maxFileSizeMb: 50,
    maxFileSizeBytes: 50 * 1024 * 1024,
    extensions: CHAT_AND_DOCUMENT_EXTENSIONS,
    accept: CHAT_AND_DOCUMENT_EXTENSIONS.join(','),
  },
  attachment: {
    maxFiles: 5,
    maxFileSizeMb: 10,
    maxFileSizeBytes: 10 * 1024 * 1024,
    maxTotalBytes: 25 * 1024 * 1024,
    multipartTimeoutMs: 90_000,
    extensions: CHAT_AND_DOCUMENT_EXTENSIONS,
    accept: CHAT_AND_DOCUMENT_EXTENSIONS.join(','),
  },
} as const;

export function isFileWithinPolicySize(
  file: { size: number },
  policy: UploadPolicyKey,
): boolean {
  return file.size <= UPLOAD_POLICY_CONFIG[policy].maxFileSizeBytes;
}
