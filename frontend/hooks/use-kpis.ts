import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { kpisService } from '@/services/kpis.service';
import { queryKeys } from '@/lib/query-keys';
import { triggerSignedDownload } from '@/lib/attachment-download';
import {
  QueryKpisDto,
  CreateKpiTargetDto,
  UpdateKpiTargetDto,
  CreateKpiMetricDto,
  UpdateKpiMetricDto,
  UpdateManualKpiActualDto,
  CompleteKpiTargetDto,
} from '@/types/kpi';

export function useKpiMe(params?: QueryKpisDto, enabled = true) {
  return useQuery({
    queryKey: queryKeys.kpis.me(params),
    queryFn: ({ signal }) => kpisService.getKpiMe(params, { signal }),
    enabled,
  });
}

export function useAllKpis(params?: QueryKpisDto, enabled = true) {
  return useQuery({
    queryKey: queryKeys.kpis.allList(params),
    queryFn: ({ signal }) => kpisService.getAllKpis(params, { signal }),
    enabled,
  });
}

export function useSalesKpis(params?: QueryKpisDto, enabled = true) {
  return useQuery({
    queryKey: queryKeys.kpis.sales(params),
    queryFn: ({ signal }) => kpisService.getSalesKpis(params, { signal }),
    enabled,
  });
}

export function useAssignableUsers(enabled = true) {
  return useQuery({
    queryKey: queryKeys.kpis.assignees(),
    queryFn: ({ signal }) => kpisService.getAssignableUsers({ signal }),
    enabled,
  });
}

export function useCreateKpiTarget() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateKpiTargetDto) => kpisService.createKpiTarget(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.kpis.all });
    },
  });
}

export function useUpdateKpiTarget() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateKpiTargetDto }) =>
      kpisService.updateKpiTarget(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.kpis.all });
    },
  });
}

export function useKpiMetrics(includeInactive = false, enabled = true) {
  return useQuery({
    queryKey: queryKeys.kpis.metrics(includeInactive),
    queryFn: ({ signal }) => kpisService.getMetricDefinitions(includeInactive, { signal }),
    enabled,
  });
}

export function useCreateKpiMetric() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateKpiMetricDto) => kpisService.createMetricDefinition(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.kpis.all });
    },
  });
}

export function useUpdateKpiMetric() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateKpiMetricDto }) =>
      kpisService.updateMetricDefinition(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.kpis.all });
    },
  });
}

export function useTargetEvidence(
  targetId?: string,
  params?: { page?: number; pageSize?: number },
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.kpis.evidence(targetId, params),
    queryFn: ({ signal }) =>
      kpisService.getTargetEvidence(targetId!, params, { signal }),
    enabled: enabled && Boolean(targetId),
  });
}

export function useRecordManualKpiActual() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      targetId,
      data,
    }: {
      targetId: string;
      data: UpdateManualKpiActualDto;
    }) => kpisService.recordManualActual(targetId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.kpis.all });
    },
  });
}

export function useToggleKpiResultLock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ targetId, isLocked }: { targetId: string; isLocked: boolean }) =>
      kpisService.toggleResultLock(targetId, { isLocked }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.kpis.all });
    },
  });
}

export function useCompleteKpiTarget() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      targetId,
      data,
    }: {
      targetId: string;
      data: CompleteKpiTargetDto;
    }) => kpisService.completeKpiTarget(targetId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.kpis.all });
    },
  });
}

export function useDownloadKpiAttachment() {
  return useMutation({
    mutationFn: async ({
      targetId,
      attachmentId,
    }: {
      targetId: string;
      attachmentId: string;
    }) => {
      const signed = await kpisService.getAttachmentDownloadUrl(
        targetId,
        attachmentId,
      );
      if (signed?.downloadUrl) {
        triggerSignedDownload(signed.downloadUrl, signed.fileName);
      }
      return signed;
    },
  });
}
