import { http, RequestOptions } from '@/lib/http-transport';
import {
  DocumentItem,
  DocumentVersionItem,
  QueryDocumentParams,
  UploadDocumentPayload,
  DownloadUrlResponse,
  DownloadUrlParams,
  CreateDocumentVersionPayload,
  QueryDocumentVersionParams,
} from '@/types/document';
import { PaginatedResponse } from '@/types/api';

export const documentsService = {
  /**
   * API-DOCUMENT-001: Lấy danh sách tài liệu của hồ sơ
   */
  getDossierDocuments: (dossierId: string, params?: QueryDocumentParams, options?: RequestOptions): Promise<PaginatedResponse<DocumentItem>> => {
    return http.getPaginated<DocumentItem>(
      `/dossiers/${dossierId}/documents`,
      { params, signal: options?.signal },
    );
  },

  /**
   * API-DOCUMENT-002: Tải lên tài liệu cho hồ sơ
   */
  uploadDossierDocument: (
    dossierId: string,
    payload: UploadDocumentPayload,
  ): Promise<DocumentItem> => {
    const formData = new FormData();
    formData.append('file', payload.file);
    if (payload.documentTypeId) {
      formData.append('documentTypeId', payload.documentTypeId);
    }
    if (payload.estimateId) {
      formData.append('estimateId', payload.estimateId);
    }
    if (payload.changeNote) {
      formData.append('changeNote', payload.changeNote);
    }

    return http.post<DocumentItem>(
      `/dossiers/${dossierId}/documents`,
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      },
    );
  },

  /**
   * API-DOCUMENT-003: Lấy chi tiết tài liệu theo ID
   */
  getDocument: (id: string, options?: RequestOptions): Promise<DocumentItem> => {
    return http.get<DocumentItem>(`/documents/${id}`, options);
  },

  /**
   * API-DOCUMENT-004: Xóa tài liệu
   */
  deleteDocument: (id: string, options?: RequestOptions): Promise<{ deleted: boolean }> => {
    return http.delete<{ deleted: boolean }>(`/documents/${id}`, options);
  },

  /**
   * API-DOCUMENT-005: Lấy signed URL download tài liệu
   */
  getDownloadUrl: (id: string, params?: DownloadUrlParams, options?: RequestOptions): Promise<DownloadUrlResponse> => {
    return http.get<DownloadUrlResponse>(
      `/documents/${id}/download-url`,
      { params, signal: options?.signal },
    );
  },

  /**
   * API-DOCVER-001: Lấy danh sách các phiên bản của tài liệu
   */
  getDocumentVersions: (id: string, params?: QueryDocumentVersionParams, options?: RequestOptions): Promise<PaginatedResponse<DocumentVersionItem>> => {
    return http.getPaginated<DocumentVersionItem>(
      `/documents/${id}/versions`,
      params ? { params, signal: options?.signal } : options,
    );
  },

  /**
   * API-DOCVER-002: Tải lên phiên bản mới của tài liệu
   */
  createDocumentVersion: (
    id: string,
    payload: CreateDocumentVersionPayload,
  ): Promise<DocumentItem> => {
    const formData = new FormData();
    formData.append('file', payload.file);
    if (payload.documentTypeId) {
      formData.append('documentTypeId', payload.documentTypeId);
    }
    if (payload.changeNote) {
      formData.append('changeNote', payload.changeNote);
    }
    if (payload.versionNote) {
      formData.append('versionNote', payload.versionNote);
    }
    if (payload.description) {
      formData.append('description', payload.description);
    }

    return http.post<DocumentItem>(
      `/documents/${id}/versions`,
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      },
    );
  },
};
