import { http, RequestOptions } from '@/lib/http-transport';
import {
  DossierItem,
  DossierComment,
  DossierCommentsResponse,
  PaginatedDossiersResponse,
  QueryDossierParams,
  CreateCommentPayload,
  QueryCommentParams,
  DossierChangeRequestsResponse,
  RespondChangeRequestPayload,
} from '@/types/dossier';
import type {
  DisplayCodeHistoryItem,
  UpdateDisplayCodePayload,
} from '@/lib/display-code';

function serializeDossierQueryParams(params?: QueryDossierParams) {
  if (!params?.statuses) return params;
  return { ...params, statuses: params.statuses.join(',') };
}

export interface SalesReportRow {
  id: string;
  code: string;
  customerName: string;
  approvedAt: string;
  revenue: number;
  cost: number;
  profit: number;
  receivable: number;
}

export interface SalesReport {
  logoUrl?: string;
  directorName?: string;
  salesName: string;
  rows: SalesReportRow[];
}

export const dossiersService = {
  getMySalesReport: (month?: string): Promise<SalesReport> =>
    http.get<SalesReport>('/dossiers/my-sales-report', {
      params: month ? { month } : undefined,
    }),

  /**
   * API-DOSSIER-001: Lấy danh sách hồ sơ phân trang và tìm kiếm
   */
  getDossiers: (params?: QueryDossierParams, options?: RequestOptions): Promise<PaginatedDossiersResponse> => {
    return http.getPaginated<DossierItem>('/dossiers', {
      params: serializeDossierQueryParams(params),
      signal: options?.signal,
    });
  },

  /**
   * API-DOSSIER-002: Lấy chi tiết hồ sơ theo ID
   */
  getDossier: (id: string, options?: RequestOptions): Promise<DossierItem> => {
    return http.get<DossierItem>(`/dossiers/${id}`, options);
  },

  getPdfMetadata: (id: string, estimateId: string): Promise<{
    logoUrl?: string;
    directorName?: string;
    preparerName?: string;
  }> => http.get(`/dossiers/${id}/pdf-metadata`, { params: { estimateId } }),

  downloadOriginalFile: (id: string, options?: RequestOptions): Promise<Blob> =>
    http.get<Blob>(`/dossiers/${id}/original-file`, {
      signal: options?.signal,
      responseType: 'blob',
    }),

  /**
   * API-DOSSIER-003: Cập nhật metadata hồ sơ
   */
  updateDossier: (id: string, data: Partial<DossierItem>): Promise<DossierItem> => {
    return http.patch<DossierItem>(`/dossiers/${id}`, data);
  },

  updateDossierDisplayCode: (
    id: string,
    payload: UpdateDisplayCodePayload,
  ): Promise<DossierItem> => {
    return http.patch<DossierItem>(`/dossiers/${id}/display-code`, payload);
  },

  getDossierDisplayCodeHistory: (
    id: string,
    options?: RequestOptions,
  ): Promise<DisplayCodeHistoryItem[]> => {
    return http.get<DisplayCodeHistoryItem[]>(
      `/dossiers/${id}/display-code-history`,
      { signal: options?.signal },
    );
  },

  /**
   * API-COMMENT-001: Lấy danh sách bình luận của hồ sơ tour
   */
  getDossierComments: (dossierId: string, params?: QueryCommentParams, options?: RequestOptions): Promise<DossierCommentsResponse> => {
    return http.get<DossierCommentsResponse>(
      `/dossiers/${dossierId}/comments`,
      { params, signal: options?.signal },
    );
  },

  /**
   * API-COMMENT-002: Tạo bình luận cho hồ sơ tour
   */
  createDossierComment: (dossierId: string, payload: CreateCommentPayload): Promise<DossierComment> => {
    return http.post<DossierComment>(`/dossiers/${dossierId}/comments`, payload);
  },

  getDossierChangeRequests: (dossierId: string, options?: RequestOptions): Promise<DossierChangeRequestsResponse> => {
    return http.get<DossierChangeRequestsResponse>(
      `/dossiers/${dossierId}/change-requests`,
      { signal: options?.signal },
    );
  },

  respondToDossierChangeRequest: (
    dossierId: string,
    requestId: string,
    payload: RespondChangeRequestPayload,
  ): Promise<unknown> => {
    return http.post<unknown>(
      `/dossiers/${dossierId}/change-requests/${requestId}/respond`,
      payload,
    );
  },

  /**
   * API-DOSSIER-005: Xóa hồ sơ
   */
  deleteDossier: (id: string, reason?: string, options?: RequestOptions): Promise<void> => {
    return http.delete<void>(`/dossiers/${id}`, {
      params: reason ? { reason } : undefined,
      signal: options?.signal,
    });
  },

  /**
   * API-DOSSIER-ARCHIVED: Lấy danh sách hồ sơ trong thùng rác / đã lưu trữ
   */
  getArchivedDossiers: (params?: QueryDossierParams, options?: RequestOptions): Promise<PaginatedDossiersResponse> => {
    return http.getPaginated<DossierItem>('/dossiers/archived', {
      params: serializeDossierQueryParams(params),
      signal: options?.signal,
    });
  },

  /**
   * API-DOSSIER-RESTORE: Khôi phục hồ sơ đã xóa
   */
  restoreDossier: (id: string, options?: RequestOptions): Promise<DossierItem> => {
    return http.post<DossierItem>(
      `/dossiers/${id}/restore`,
      {},
      { signal: options?.signal },
    );
  },

  /**
   * API-DOSSIER-PURGE: Xóa vĩnh viễn hồ sơ khỏi hệ thống (CEO/Admin only)
   */
  purgeDossier: (id: string, options?: RequestOptions): Promise<void> => {
    return http.delete<void>(`/dossiers/${id}/purge`, {
      signal: options?.signal,
    });
  },
};
