import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { tasksService } from '@/services/tasks.service';
import { queryKeys } from '@/lib/query-keys';
import { triggerSignedDownload } from '@/lib/attachment-download';
import {
  TaskItem,
  QueryTaskParams,
  CreateTaskInput,
  UpdateTaskInput,
  PaginatedTasksResponse,
} from '@/types/task';
import { message } from 'antd';

/**
 * Deep Hook: Lấy danh sách công việc điều hành / cá nhân
 * Tự động gắn AbortSignal và quản lý queryKeys
 */
export function useTasksList(
  params?: QueryTaskParams,
  options?: { enabled?: boolean },
) {
  const query = useQuery<PaginatedTasksResponse>({
    queryKey: queryKeys.tasks.list(params),
    queryFn: ({ signal }) => tasksService.getTasks(params, { signal }),
    enabled: options?.enabled ?? true,
  });

  const raw = query.data;
  const tasks: TaskItem[] = raw?.data || [];
  const total: number = raw?.meta?.total ?? 0;

  return {
    ...query,
    tasks,
    total,
  };
}

/**
 * Deep Hook: Lấy chi tiết một công việc theo ID
 */
export function useTaskDetail(id?: string | null) {
  return useQuery<TaskItem>({
    queryKey: queryKeys.tasks.detail(id || ''),
    queryFn: ({ signal }) => tasksService.getTask(id!, { signal }),
    enabled: Boolean(id),
  });
}

/**
 * Deep Hook: Các thao tác cập nhật công việc (Tạo mới, Cập nhật trạng thái, Sửa)
 */
export function useTaskMutations() {
  const queryClient = useQueryClient();

  const invalidateTasks = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboards.all });
    queryClient.invalidateQueries({ queryKey: queryKeys.kpis.all });
  };

  const createMutation = useMutation({
    mutationFn: (data: CreateTaskInput) => tasksService.createTask(data),
    onSuccess: () => {
      message.success('Đã tạo công việc mới thành công');
      invalidateTasks();
    },
    onError: (err: any) => {
      message.error(err.message || 'Lỗi khi tạo công việc');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateTaskInput }) =>
      tasksService.updateTask(id, data),
    onSuccess: () => {
      message.success('Đã cập nhật công việc thành công');
      invalidateTasks();
    },
    onError: (err: any) => {
      message.error(err.message || 'Lỗi khi cập nhật công việc');
    },
  });

  return {
    createTask: createMutation.mutateAsync,
    isCreating: createMutation.isPending,
    updateTask: updateMutation.mutateAsync,
    isUpdating: updateMutation.isPending,
  };
}

export function useUploadTaskAttachments() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, files }: { taskId: string; files: File[] }) =>
      tasksService.uploadAttachments(taskId, files),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.tasks.detail(variables.taskId),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.kpis.all });
    },
  });
}

export function useDeleteTaskAttachment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      taskId,
      attachmentId,
    }: {
      taskId: string;
      attachmentId: string;
    }) => tasksService.deleteAttachment(taskId, attachmentId),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.tasks.detail(variables.taskId),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.kpis.all });
    },
  });
}

export function useDownloadTaskAttachment() {
  return useMutation({
    mutationFn: async ({
      taskId,
      attachmentId,
    }: {
      taskId: string;
      attachmentId: string;
    }) => {
      const signed = await tasksService.getAttachmentDownloadUrl(
        taskId,
        attachmentId,
      );
      if (signed?.downloadUrl) {
        triggerSignedDownload(signed.downloadUrl, signed.fileName);
      }
      return signed;
    },
  });
}
