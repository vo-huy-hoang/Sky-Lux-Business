import { http, RequestOptions } from '@/lib/http-transport';
import { EstimateItem, EstimateStatus, PaginatedEstimatesResponse } from '@/types/estimate';

export const estimatesService = {
  /**
   * API-ESTIMATE-001: Lấy danh sách báo giá/dự toán của hồ sơ vụ việc
   */
  getDossierEstimates: (dossierId: string, options?: RequestOptions): Promise<PaginatedEstimatesResponse> => {
    return http.getPaginated<EstimateItem>('/estimates', {
      params: { dossierId, page: 1, limit: 100 },
      signal: options?.signal,
    });
  },

  getEstimates: (
    params?: {
      page?: number;
      limit?: number;
      search?: string;
      dossierId?: string;
      status?: EstimateStatus;
    },
    options?: RequestOptions,
  ): Promise<PaginatedEstimatesResponse> =>
    http.getPaginated<EstimateItem>('/estimates', {
      params,
      signal: options?.signal,
    }),

  /**
   * API-ESTIMATE-002: Lấy chi tiết một báo giá/dự toán
   */
  getEstimate: (id: string, options?: RequestOptions): Promise<EstimateItem> => {
    return http.get<EstimateItem>(`/estimates/${id}`, {
      signal: options?.signal,
    });
  },

  /**
   * API-ESTIMATE-003: Cập nhật thông tin/trạng thái báo giá
   */
  updateEstimate: (id: string, data: Partial<EstimateItem>): Promise<EstimateItem> => {
    return http.patch<EstimateItem>(`/estimates/${id}`, data);
  },
};
