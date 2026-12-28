import { http, RequestOptions } from '@/lib/http-transport';
import {
  CustomerReportRow,
  ExportReportPayload,
  PaginatedReportResponse,
  ReportQueryParams,
  ReportType,
  RevenueReportRow,
  SalesPerformanceReportRow,
  SupplierReportRow,
} from '@/types/report';
import { PaginatedResponse } from '@/types/api';

export interface SavedReport {
  id: string;
  name: string;
  reportType: string;
  filters: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export const reportsService = {
  /** API-REPORT-001: Báo cáo doanh thu theo dossier và ngày khóa hồ sơ. */
  getRevenue: (
    params?: ReportQueryParams,
    options?: RequestOptions,
  ): Promise<PaginatedReportResponse<RevenueReportRow>> =>
    http.get<PaginatedReportResponse<RevenueReportRow>>('/reports/revenue', {
      params,
      signal: options?.signal,
    }),

  /** API-REPORT-002: Báo cáo hiệu suất theo Sales. */
  getSalesPerformance: (
    params?: ReportQueryParams,
    options?: RequestOptions,
  ): Promise<PaginatedReportResponse<SalesPerformanceReportRow>> =>
    http.get<PaginatedReportResponse<SalesPerformanceReportRow>>(
      '/reports/sales-performance',
      { params, signal: options?.signal },
    ),

  /** API-REPORT-003: Báo cáo tổng hợp theo khách hàng. */
  getCustomer: (
    params?: ReportQueryParams,
    options?: RequestOptions,
  ): Promise<PaginatedReportResponse<CustomerReportRow>> =>
    http.get<PaginatedReportResponse<CustomerReportRow>>('/reports/customer', {
      params,
      signal: options?.signal,
    }),

  /** API-REPORT-004: Báo cáo chi phí theo nhà cung cấp. */
  getSupplier: (
    params?: ReportQueryParams,
    options?: RequestOptions,
  ): Promise<PaginatedReportResponse<SupplierReportRow>> =>
    http.get<PaginatedReportResponse<SupplierReportRow>>('/reports/supplier', {
      params,
      signal: options?.signal,
    }),

  /** API-REPORT-005: Tạo và tải file báo cáo. */
  exportReport: (
    payload: ExportReportPayload,
    options?: RequestOptions,
  ): Promise<Blob> =>
    http.post<Blob>('/reports/export', payload, {
      signal: options?.signal,
      responseType: 'blob',
    }),

  /** Dữ liệu đầy đủ theo bộ lọc và quyền xuất báo cáo. */
  getExportData: (payload: ExportReportPayload, options?: RequestOptions) =>
    http.post<{ reportType: ReportType; rows: Record<string, unknown>[] }>(
      '/reports/export-data', payload, { signal: options?.signal },
    ),

  getSaved: (
    params?: { page?: number; pageSize?: number; search?: string },
    options?: RequestOptions,
  ): Promise<PaginatedResponse<SavedReport>> =>
    http.getPaginated<SavedReport>('/reports', {
      params,
      signal: options?.signal,
    }),

  createSaved: (
    data: { name: string; reportType: string; filters?: Record<string, unknown> },
    options?: RequestOptions,
  ): Promise<SavedReport> =>
    http.post<SavedReport>('/reports', data, {
      signal: options?.signal,
    }),

  removeSaved: (id: string, options?: RequestOptions): Promise<{ deleted: boolean }> =>
    http.delete<{ deleted: boolean }>(`/reports/${id}`, {
      signal: options?.signal,
    }),
};

export function reportTypeLabel(reportType: ReportType): string {
  const labels: Record<ReportType, string> = {
    revenue: 'Doanh thu',
    'sales-performance': 'Hiệu suất Sales',
    customer: 'Khách hàng',
    supplier: 'Nhà cung cấp',
  };
  return labels[reportType];
}
