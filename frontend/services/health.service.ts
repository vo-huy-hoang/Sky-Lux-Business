import { http, RequestOptions } from '@/lib/http-transport';
import { HealthCheckResponse } from '@/types/health';

export const healthService = {
  /**
   * API-HEALTH-001: Lấy trạng thái sức khỏe hệ thống (Database, Memory)
   */
  getSystemHealth: (options?: RequestOptions): Promise<HealthCheckResponse> => {
    return http.get<HealthCheckResponse>('/health', {
      signal: options?.signal,
    });
  },
};
