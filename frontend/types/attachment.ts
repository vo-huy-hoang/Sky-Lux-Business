export const ATTACHMENT_UPLOAD_LIMITS = {
  maxFiles: 5,
  maxFileSizeBytes: 10 * 1024 * 1024, // 10 MB / file
  maxTotalBytes: 25 * 1024 * 1024, // 25 MB cumulative request payload
  multipartTimeoutMs: 90_000,
} as const;

export const ATTACHMENT_ALLOWED_EXTENSIONS = [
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

export const ATTACHMENT_ACCEPT_ATTR = ATTACHMENT_ALLOWED_EXTENSIONS.join(',');

export interface AttachmentSummary {
  id: string;
  entityType: string;
  entityId: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  uploadedBy: string | null;
  createdAt: string;
}

export interface SignedAttachmentDownloadResponse {
  downloadUrl: string;
  expiresIn: number;
  fileName: string;
  mimeType: string;
}
