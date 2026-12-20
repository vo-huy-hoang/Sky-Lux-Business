import { http, RequestOptions } from '@/lib/http-transport';
import { TrashEntityType, TrashResponse } from '@/types/trash';

export interface TrashQueryParams {
  page?: number;
  pageSize?: number;
  search?: string;
}

export const trashService = {
  getDeleted: (
    entity: TrashEntityType,
    params?: TrashQueryParams,
    options?: RequestOptions,
  ): Promise<TrashResponse> =>
    http.get<TrashResponse>(`/trash/${entity}`, {
      params,
      signal: options?.signal,
    }),

  restore: (
    entity: TrashEntityType,
    id: string,
    options?: RequestOptions,
  ): Promise<{ restored: boolean }> =>
    http.post<{ restored: boolean }>(
      `/trash/${entity}/${id}/restore`,
      {},
      { signal: options?.signal },
    ),
};
