import { createUploadMulterOptions } from '../../shared/storage/file-validation.util';
import { ATTACHMENT_UPLOAD_LIMITS } from '../../shared/storage/upload-policy.constants';

export { ATTACHMENT_UPLOAD_LIMITS };

export function createAttachmentMulterOptions() {
  return createUploadMulterOptions('attachment', {
    files: ATTACHMENT_UPLOAD_LIMITS.maxFiles,
  });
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
