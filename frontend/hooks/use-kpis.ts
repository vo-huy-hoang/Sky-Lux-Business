import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { kpisService } from '@/services/kpis.service';
import { queryKeys } from '@/lib/query-keys';
import {
  QueryKpisDto,
  CreateKpiTargetDto,
  UpdateKpiTargetDto,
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
