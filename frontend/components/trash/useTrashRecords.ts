'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { useAuthStore } from '@/lib/stores/auth-store';
import {
  canRestoreTrashEntity,
  canViewTrashEntity,
} from '@/lib/authorization-policy';
import { queryKeys } from '@/lib/query-keys';
import { trashService } from '@/services/trash.service';
import type { TrashEntityType } from '@/types/trash';
import { getTrashEntityInvalidationKeys } from './trash-config';

export interface UseTrashRecordsOptions {
  entity: TrashEntityType;
  page: number;
  pageSize: number;
  search?: string;
  enabled?: boolean;
  onRestored?: () => void;
}

export function useTrashRecords({
  entity,
  page,
  pageSize,
  search,
  enabled = true,
  onRestored,
}: UseTrashRecordsOptions) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);

  const canView = canViewTrashEntity(user, entity);
  const canRestore = canRestoreTrashEntity(user, entity);
  const normalizedSearch = search?.trim() || undefined;

  const query = useQuery({
    queryKey: queryKeys.trash.list(entity, {
      page,
      pageSize,
      search: normalizedSearch,
    }),
    queryFn: ({ signal }) =>
      trashService.getDeleted(
        entity,
        {
          page,
          pageSize,
          search: normalizedSearch,
        },
        { signal },
      ),
    enabled: Boolean(enabled && canView),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => trashService.restore(entity, id),
    onSuccess: () => {
      message.success('Đã khôi phục dữ liệu thành công');
      queryClient.invalidateQueries({ queryKey: queryKeys.trash.all });
      for (const invalidationKey of getTrashEntityInvalidationKeys(entity)) {
        queryClient.invalidateQueries({ queryKey: [...invalidationKey] });
      }
      onRestored?.();
    },
    onError: (error: unknown) => {
      const errorMessage =
        error instanceof Error && error.message
          ? error.message
          : 'Không thể khôi phục dữ liệu';
      message.error(errorMessage);
    },
  });

  return {
    canView,
    canRestore,
    query,
    restoreMutation,
  };
}
