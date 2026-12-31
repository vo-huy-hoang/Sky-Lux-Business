import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { dossiersService } from '@/services/dossiers.service';
import { queryKeys } from '@/lib/query-keys';
import {
  DossierItem,
  QueryDossierParams,
  PaginatedDossiersResponse,
  DossierCommentsResponse,
  CreateCommentPayload,
  QueryCommentParams,
  DossierChangeRequestsResponse,
  RespondChangeRequestPayload,
} from '@/types/dossier';
import type {
  DisplayCodeHistoryItem,
  UpdateDisplayCodePayload,
} from '@/lib/display-code';

/**
 * Hook lấy danh sách hồ sơ phân trang và tìm kiếm
 */
export function useDossiersList(params?: QueryDossierParams, options?: { enabled?: boolean }) {
  return useQuery<PaginatedDossiersResponse>({
    queryKey: queryKeys.dossiers.list(params),
    queryFn: ({ signal }) => dossiersService.getDossiers(params, { signal }),
    ...options,
  });
}

/**
 * Hook lấy chi tiết hồ sơ tour theo ID
 */
export function useDossierDetail(id: string, options?: { enabled?: boolean }) {
  return useQuery<DossierItem>({
    queryKey: queryKeys.dossiers.detail(id),
    queryFn: ({ signal }) => dossiersService.getDossier(id, { signal }),
    ...options,
    enabled: Boolean(id) && (options?.enabled ?? true),
  });
}

/**
 * Hook cập nhật thông tin/metadata của hồ sơ tour
 */
export function useUpdateDossierMetadata() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<DossierItem> }) =>
      dossiersService.updateDossier(id, data),
    onSuccess: (data) => {
      // Đồng bộ tức thì cache chi tiết hồ sơ để tránh giật giao diện và tránh stale version khi sửa liên tiếp
      queryClient.setQueryData<DossierItem>(
        queryKeys.dossiers.detail(data.id),
        (prev) => (prev ? { ...prev, ...data } : data),
      );
      // Invalidate chi tiết hồ sơ
      queryClient.invalidateQueries({ queryKey: queryKeys.dossiers.detail(data.id) });
      // Invalidate toàn bộ danh sách và dashboards
      queryClient.invalidateQueries({ queryKey: queryKeys.dossiers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboards.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.approvals.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.imports.all });
    },
  });
}

/**
 * Hook xóa hồ sơ tour (API-DOSSIER-005)
 */
export function useDeleteDossier() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      dossiersService.deleteDossier(id, reason),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.dossiers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboards.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.approvals.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.imports.all });
      queryClient.removeQueries({ queryKey: queryKeys.dossiers.detail(variables.id) });
    },
  });
}

/**
 * Hook lấy danh sách hồ sơ trong thùng rác / đã lưu trữ
 */
export function useArchivedDossiersList(
  params?: QueryDossierParams,
  options?: { enabled?: boolean },
) {
  return useQuery<PaginatedDossiersResponse>({
    queryKey: queryKeys.dossiers.archivedList(params),
    queryFn: ({ signal }) => dossiersService.getArchivedDossiers(params, { signal }),
    ...options,
  });
}

/**
 * Hook khôi phục hồ sơ đã xóa (API-DOSSIER-RESTORE)
 */
export function useRestoreDossier() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => dossiersService.restoreDossier(id),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.dossiers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboards.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.approvals.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.imports.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.dossiers.detail(data.id) });
    },
  });
}

/**
 * Hook xóa vĩnh viễn hồ sơ khỏi hệ thống (API-DOSSIER-PURGE)
 */
export function usePurgeDossier() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => dossiersService.purgeDossier(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.dossiers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboards.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.approvals.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.imports.all });
      queryClient.removeQueries({ queryKey: queryKeys.dossiers.detail(id) });
    },
  });
}

/**
 * Hook lấy danh sách bình luận của hồ sơ tour (API-COMMENT-001)
 */
export function useDossierComments(dossierId: string, params?: QueryCommentParams, options?: { enabled?: boolean }) {
  return useQuery<DossierCommentsResponse>({
    queryKey: queryKeys.dossiers.comments(dossierId, params),
    queryFn: ({ signal }) => dossiersService.getDossierComments(dossierId, params, { signal }),
    ...options,
    enabled: Boolean(dossierId) && (options?.enabled ?? true),
  });
}


/**
 * Hook tạo bình luận cho hồ sơ tour (API-COMMENT-002)
 */
export function useCreateDossierComment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      dossierId,
      payload,
    }: {
      dossierId: string;
      payload: CreateCommentPayload;
    }) => dossiersService.createDossierComment(dossierId, payload),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.dossiers.comments(variables.dossierId),
      });
    },
  });
}

export function useDossierChangeRequests(
  dossierId: string,
  options?: { enabled?: boolean },
) {
  return useQuery<DossierChangeRequestsResponse>({
    queryKey: queryKeys.dossiers.changeRequests(dossierId),
    queryFn: ({ signal }) =>
      dossiersService.getDossierChangeRequests(dossierId, { signal }),
    enabled: Boolean(dossierId) && (options?.enabled ?? true),
  });
}

export function useRespondToDossierChangeRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      dossierId,
      requestId,
      payload,
    }: {
      dossierId: string;
      requestId: string;
      payload: RespondChangeRequestPayload;
    }) =>
      dossiersService.respondToDossierChangeRequest(dossierId, requestId, payload),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.dossiers.changeRequests(variables.dossierId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.dossiers.detail(variables.dossierId),
      });
    },
  });
}

export function useDossierDisplayCodeHistory(
  dossierId?: string,
  options?: { enabled?: boolean },
) {
  return useQuery<DisplayCodeHistoryItem[]>({
    queryKey: queryKeys.dossiers.displayCodeHistory(dossierId),
    queryFn: ({ signal }) =>
      dossiersService.getDossierDisplayCodeHistory(dossierId!, { signal }),
    enabled: Boolean(dossierId) && (options?.enabled ?? true),
  });
}

export function useUpdateDossierDisplayCode() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateDisplayCodePayload;
    }) => dossiersService.updateDossierDisplayCode(id, payload),
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.dossiers.detail(variables.id),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.dossiers.displayCodeHistory(variables.id),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.dossiers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboards.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.approvals.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.imports.all });
      if (data?.id) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.estimates.dossierList(data.id),
        });
      }
    },
  });
}
