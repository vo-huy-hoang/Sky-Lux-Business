import { http, RequestOptions } from '@/lib/http-transport';
import {
  AuditLogItem,
  QueryAuditLogParams,
  PaginatedAuditLogResponse,
} from '@/types/audit-log';

export const auditLogsService = {
  /**
   * API-AUDIT-001: Lấy danh sách nhật ký kiểm toán phân trang và lọc
   */
  getAuditLogs: (params?: QueryAuditLogParams, options?: RequestOptions): Promise<PaginatedAuditLogResponse> => {
    return http.getPaginated<AuditLogItem>('/audit-logs', {
      params,
      signal: options?.signal,
    });
  },

  /**
   * API-AUDIT-002: Lấy chi tiết nhật ký kiểm toán theo ID
   */
  getAuditLog: (id: string, options?: RequestOptions): Promise<AuditLogItem> => {
    return http.get<AuditLogItem>(`/audit-logs/${id}`, options);
  },
};
