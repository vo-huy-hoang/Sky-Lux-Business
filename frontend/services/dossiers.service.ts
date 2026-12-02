import { apiClient, RequestOptions } from '@/lib/api-client';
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

export const dossiersService = {
  /**
   * API-DOSSIER-001: Lấy danh sách hồ sơ phân trang và tìm kiếm
   */
  getDossiers: (params?: QueryDossierParams, options?: RequestOptions) => {
    const serializedParams = params?.statuses
      ? { ...params, statuses: params.statuses.join(',') }
      : params;
    return apiClient.get<any, PaginatedDossiersResponse>('/dossiers', {
      params: serializedParams,
      signal: options?.signal,
    });
  },

  /**
   * API-DOSSIER-002: Lấy chi tiết hồ sơ theo ID
   */
  getDossier: (id: string, options?: RequestOptions) => {
    return options?.signal
      ? apiClient.get<any, DossierItem>(`/dossiers/${id}`, { signal: options.signal })
      : apiClient.get<any, DossierItem>(`/dossiers/${id}`);
  },



  /**
   * API-DOSSIER-003: Cập nhật metadata hồ sơ
   */
  updateDossier: (id: string, data: Partial<DossierItem>) => {
    return apiClient.patch<any, DossierItem>(`/dossiers/${id}`, data);
  },

  /**
   * API-COMMENT-001: Lấy danh sách bình luận của hồ sơ tour
   */
  getDossierComments: (dossierId: string, params?: QueryCommentParams, options?: RequestOptions) => {
    return apiClient.get<any, DossierCommentsResponse>(
      `/dossiers/${dossierId}/comments`,
      { params, signal: options?.signal },
    );
  },


  /**
   * API-COMMENT-002: Tạo bình luận cho hồ sơ tour
   */
  createDossierComment: (dossierId: string, payload: CreateCommentPayload) => {
    return apiClient.post<any, DossierComment>(`/dossiers/${dossierId}/comments`, payload);
  },

  getDossierChangeRequests: (dossierId: string, options?: RequestOptions) => {
    return apiClient.get<any, DossierChangeRequestsResponse>(
      `/dossiers/${dossierId}/change-requests`,
      { signal: options?.signal },
    );
  },

  respondToDossierChangeRequest: (
    dossierId: string,
    requestId: string,
    payload: RespondChangeRequestPayload,
  ) => {
    return apiClient.post<any, unknown>(
      `/dossiers/${dossierId}/change-requests/${requestId}/respond`,
      payload,
    );
  },

  /**
   * API-DOSSIER-005: Xóa hồ sơ
   */
  deleteDossier: (id: string, reason?: string, options?: RequestOptions) => {
    return apiClient.delete<any, void>(`/dossiers/${id}`, {
      params: reason ? { reason } : undefined,
      signal: options?.signal,
    });
  },

  /**
   * API-DOSSIER-ARCHIVED: Lấy danh sách hồ sơ trong thùng rác / đã lưu trữ
   */
  getArchivedDossiers: (params?: QueryDossierParams, options?: RequestOptions) => {
    return apiClient.get<any, PaginatedDossiersResponse>('/dossiers/archived', {
      params,
      signal: options?.signal,
    });
  },

  /**
   * API-DOSSIER-RESTORE: Khôi phục hồ sơ đã xóa
   */
  restoreDossier: (id: string, options?: RequestOptions) => {
    return apiClient.post<any, DossierItem>(
      `/dossiers/${id}/restore`,
      {},
      { signal: options?.signal },
    );
  },

  /**
   * API-DOSSIER-PURGE: Xóa vĩnh viễn hồ sơ khỏi hệ thống (CEO/Admin only)
   */
  purgeDossier: (id: string, options?: RequestOptions) => {
    return apiClient.delete<any, void>(`/dossiers/${id}/purge`, {
      signal: options?.signal,
    });
  },
};
