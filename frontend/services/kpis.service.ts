import { http, RequestOptions } from '@/lib/http-transport';
import {
  PaginatedKpisResponse,
  QueryKpisDto,
  CreateKpiTargetDto,
  UpdateKpiTargetDto,
  KpiTarget,
  KpisMeResponse,
  KpiAssignee,
  KpiResultData,
} from '@/types/kpi';

export const kpisService = {
  getKpiMe: (params?: QueryKpisDto, options?: RequestOptions): Promise<KpisMeResponse> =>
    http.get<KpisMeResponse>('/kpis/me', {
      params,
      signal: options?.signal,
    }),

  getAllKpis: (params?: QueryKpisDto, options?: RequestOptions): Promise<PaginatedKpisResponse> =>
    http.getPaginated<KpiResultData>('/kpis', {
      params,
      signal: options?.signal,
    }),

  getSalesKpis: (params?: QueryKpisDto, options?: RequestOptions): Promise<PaginatedKpisResponse> =>
    http.getPaginated<KpiResultData>('/kpis/sales', {
      params,
      signal: options?.signal,
    }),

  createKpiTarget: (data: CreateKpiTargetDto, options?: RequestOptions): Promise<KpiTarget> =>
    http.post<KpiTarget>('/kpis/targets', data, {
      signal: options?.signal,
    }),

  updateKpiTarget: (id: string, data: UpdateKpiTargetDto, options?: RequestOptions): Promise<KpiTarget> =>
    http.patch<KpiTarget>(`/kpis/targets/${id}`, data, {
      signal: options?.signal,
    }),

  getAssignableUsers: (options?: RequestOptions): Promise<{ data: KpiAssignee[]; meta: { total: number } }> =>
    http.get<{ data: KpiAssignee[]; meta: { total: number } }>('/kpis/assignees', {
      signal: options?.signal,
    }),
};
