import { UPLOAD_POLICY_CONFIG } from '../lib/upload-policy';

export const ATTACHMENT_UPLOAD_LIMITS = {
  maxFiles: UPLOAD_POLICY_CONFIG.attachment.maxFiles,
  maxFileSizeBytes: UPLOAD_POLICY_CONFIG.attachment.maxFileSizeBytes,
  maxTotalBytes: UPLOAD_POLICY_CONFIG.attachment.maxTotalBytes,
  multipartTimeoutMs: UPLOAD_POLICY_CONFIG.attachment.multipartTimeoutMs,
} as const;

export const ATTACHMENT_ALLOWED_EXTENSIONS = UPLOAD_POLICY_CONFIG.attachment.extensions;

export const ATTACHMENT_ACCEPT_ATTR = UPLOAD_POLICY_CONFIG.attachment.accept;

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
