export const ATTACHMENT_UPLOAD_LIMITS = {
  maxFiles: 5,
  maxFileSizeBytes: 10 * 1024 * 1024, // 10 MB per file (Cloudinary raw & Nginx safe)
  maxTotalBytes: 25 * 1024 * 1024, // 25 MB cumulative request payload
} as const;

export function createAttachmentMulterOptions() {
  return {
    limits: {
      fileSize: ATTACHMENT_UPLOAD_LIMITS.maxFileSizeBytes,
      files: ATTACHMENT_UPLOAD_LIMITS.maxFiles,
    },
  };
}

export const ATTACHMENT_ENTITY_TYPES = {
  KPI_COMPLETION_LOG: 'KPI_COMPLETION_LOG',
  TASK: 'TASK',
} as const;

export type AttachmentEntityType =
  (typeof ATTACHMENT_ENTITY_TYPES)[keyof typeof ATTACHMENT_ENTITY_TYPES];

export interface AttachmentTargetRef {
  entityType: AttachmentEntityType;
  entityId: string;
}

export interface AttachmentSummary {
  id: string;
  entityType: string;
  entityId: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  uploadedBy: string | null;
  createdAt: Date;
}

export interface SignedAttachmentDownloadResult {
  downloadUrl: string;
  expiresIn: number;
  fileName: string;
  mimeType: string;
}
