import { http, RequestOptions } from '@/lib/http-transport';
import {
  QueryDashboardParams,
  SalesDashboardData,
  OperatorDashboardData,
  CeoDashboardData,
  OperatorSalesSummaryItem,
  OperatorMonthlyTrendItem,
  CeoMonthlyTrendItem,
  SalesDossierTrendPeriod,
  SalesDossierTrendPoint,
} from '@/types/dashboard';

export const dashboardsService = {
  getSalesDossierTrend: (period: SalesDossierTrendPeriod, options?: RequestOptions) =>
    http.get<SalesDossierTrendPoint[]>('/dashboard/sales/dossier-trend', {
      params: { period },
      signal: options?.signal,
    }),

  /**
   * API-DASHBOARD-001: Lấy thông tin dashboard cho Sales
   */
  getSalesDashboard: (params?: QueryDashboardParams, options?: RequestOptions): Promise<SalesDashboardData> => {
    return http.get<SalesDashboardData>('/dashboard/sales', {
      params,
      signal: options?.signal,
    });
  },

  /**
   * API-DASHBOARD-002: Lấy thông tin dashboard cho Operator (Vận hành)
   */
  getOperatorDashboard: (params?: QueryDashboardParams, options?: RequestOptions): Promise<OperatorDashboardData> => {
    return http.get<OperatorDashboardData>('/dashboard/operator', {
      params,
      signal: options?.signal,
    });
  },

  /**
   * API-DASHBOARD-003: Lấy thông tin dashboard cho CEO (Giám đốc)
   */
  getCeoDashboard: (params?: QueryDashboardParams, options?: RequestOptions): Promise<CeoDashboardData> => {
    return http.get<CeoDashboardData>('/dashboard/ceo', {
      params,
      signal: options?.signal,
    });
  },

  /**
   * API-DASHBOARD-004: Tổng hợp hiệu suất và doanh thu theo Sales
   */
  getOperatorSalesSummary: (options?: RequestOptions): Promise<OperatorSalesSummaryItem[]> => {
    return http.get<OperatorSalesSummaryItem[]>('/dashboard/operator/sales-summary', {
      signal: options?.signal,
    });
  },

  /**
   * API-DASHBOARD-005: Xu hướng tạo hồ sơ và doanh thu theo tháng
   */
  getOperatorMonthlyTrend: (months = 6, options?: RequestOptions): Promise<OperatorMonthlyTrendItem[]> => {
    return http.get<OperatorMonthlyTrendItem[]>('/dashboard/operator/monthly-trend', {
      params: { months },
      signal: options?.signal,
    });
  },

  /**
   * API-DASHBOARD-006: Xu hướng doanh thu, chi phí, lợi nhuận 12 tháng theo năm cho CEO
   */
  getCeoMonthlyTrend: (year = new Date().getFullYear(), options?: RequestOptions, allTime = false): Promise<CeoMonthlyTrendItem[]> => {
    return http.get<CeoMonthlyTrendItem[]>('/dashboard/ceo/monthly-trend', {
      params: { year, ...(allTime ? { allTime: true } : {}) },
      signal: options?.signal,
    });
  },
};
