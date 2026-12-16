import { http, RequestOptions } from '@/lib/http-transport';
import { buildAttachmentFormData } from '@/lib/attachment-download';
import {
  ATTACHMENT_UPLOAD_LIMITS,
  SignedAttachmentDownloadResponse,
} from '@/types/attachment';
import {
  PaginatedKpisResponse,
  QueryKpisDto,
  CreateKpiTargetDto,
  UpdateKpiTargetDto,
  KpiTarget,
  KpisMeResponse,
  KpiAssignee,
  KpiResultData,
  KpiMetricDefinition,
  CreateKpiMetricDto,
  UpdateKpiMetricDto,
  KpiTargetEvidenceResponse,
  UpdateManualKpiActualDto,
  ToggleKpiResultLockDto,
  CompleteKpiTargetDto,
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

  createKpiTarget: (
    data: CreateKpiTargetDto,
    options?: RequestOptions,
  ): Promise<{ data: KpiTarget; meta: Record<string, unknown> }> =>
    http.post('/kpis/targets', data, {
      signal: options?.signal,
    }),

  updateKpiTarget: (
    id: string,
    data: UpdateKpiTargetDto,
    options?: RequestOptions,
  ): Promise<{ data: KpiTarget; meta: Record<string, unknown> }> =>
    http.patch(`/kpis/targets/${id}`, data, {
      signal: options?.signal,
    }),

  getAssignableUsers: (options?: RequestOptions): Promise<{ data: KpiAssignee[]; meta: { total: number } }> =>
    http.get<{ data: KpiAssignee[]; meta: { total: number } }>('/kpis/assignees', {
      signal: options?.signal,
    }),

  getMetricDefinitions: (
    includeInactive = false,
    options?: RequestOptions,
  ): Promise<{ data: KpiMetricDefinition[]; meta: { total: number } }> =>
    http.get<{ data: KpiMetricDefinition[]; meta: { total: number } }>('/kpis/metrics', {
      params: includeInactive ? { includeInactive: true } : undefined,
      signal: options?.signal,
    }),

  createMetricDefinition: (
    data: CreateKpiMetricDto,
    options?: RequestOptions,
  ): Promise<{ data: KpiMetricDefinition; meta: Record<string, unknown> }> =>
    http.post('/kpis/metrics', data, { signal: options?.signal }),

  updateMetricDefinition: (
    id: string,
    data: UpdateKpiMetricDto,
    options?: RequestOptions,
  ): Promise<{ data: KpiMetricDefinition; meta: Record<string, unknown> }> =>
    http.patch(`/kpis/metrics/${id}`, data, { signal: options?.signal }),

  getTargetEvidence: (
    targetId: string,
    params?: { page?: number; pageSize?: number },
    options?: RequestOptions,
  ): Promise<KpiTargetEvidenceResponse> =>
    http.get<KpiTargetEvidenceResponse>(`/kpis/targets/${targetId}/evidence`, {
      params,
      signal: options?.signal,
    }),

  recordManualActual: (
    targetId: string,
    data: UpdateManualKpiActualDto,
    options?: RequestOptions,
  ): Promise<{ data: KpiResultData; meta: Record<string, unknown> }> =>
    http.patch(`/kpis/results/${targetId}/actual`, data, {
      signal: options?.signal,
    }),

  toggleResultLock: (
    targetId: string,
    data: ToggleKpiResultLockDto,
    options?: RequestOptions,
  ): Promise<{ data: KpiResultData; meta: Record<string, unknown> }> =>
    http.patch(`/kpis/results/${targetId}/lock`, data, {
      signal: options?.signal,
    }),

  completeKpiTarget: (
    targetId: string,
    data: CompleteKpiTargetDto,
    options?: RequestOptions,
  ): Promise<{ data: KpiResultData; meta: Record<string, unknown> }> => {
    if (data.files && data.files.length > 0) {
      const formData = buildAttachmentFormData(
        {
          incrementBy: data.incrementBy,
          note: data.note?.trim(),
        },
        data.files,
      );

      return http.post(`/kpis/targets/${targetId}/complete`, formData, {
        timeout: ATTACHMENT_UPLOAD_LIMITS.multipartTimeoutMs,
        signal: options?.signal,
      });
    }

    const jsonPayload: Record<string, unknown> = {};
    if (data.incrementBy !== undefined) {
      jsonPayload.incrementBy = data.incrementBy;
    }
    if (data.note !== undefined) {
      jsonPayload.note = data.note;
    }

    return http.post(`/kpis/targets/${targetId}/complete`, jsonPayload, {
      signal: options?.signal,
    });
  },

  getAttachmentDownloadUrl: (
    targetId: string,
    attachmentId: string,
    options?: RequestOptions,
  ): Promise<SignedAttachmentDownloadResponse> =>
    http.get<SignedAttachmentDownloadResponse>(
      `/kpis/targets/${targetId}/attachments/${attachmentId}/download-url`,
      { signal: options?.signal },
    ),
};
