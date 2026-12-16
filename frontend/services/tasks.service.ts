import { http, RequestOptions } from '@/lib/http-transport';
import { buildAttachmentFormData } from '@/lib/attachment-download';
import {
  ATTACHMENT_UPLOAD_LIMITS,
  AttachmentSummary,
  SignedAttachmentDownloadResponse,
} from '@/types/attachment';
import {
  PaginatedTasksResponse,
  QueryTaskParams,
  TaskActionInput,
  TaskExtensionRequestInput,
  CreateChecklistItemInput,
  CreateTaskInput,
  UpdateChecklistItemInput,
  TaskChecklistItem,
  TaskItem,
  UpdateTaskInput,
} from '@/types/task';

type TaskEnvelope<T> = { data: T; meta: Record<string, unknown> };

function unwrapTaskPayload<T>(payload: T | TaskEnvelope<T>): T {
  if (
    payload &&
    typeof payload === 'object' &&
    'data' in payload &&
    'meta' in payload
  ) {
    return (payload as TaskEnvelope<T>).data;
  }
  return payload as T;
}

export const tasksService = {
  getTasks: (params?: QueryTaskParams, options?: RequestOptions): Promise<PaginatedTasksResponse> =>
    http.getPaginated<TaskItem>('/tasks', {
      params,
      signal: options?.signal,
    }),

  getTask: async (id: string, options?: RequestOptions): Promise<TaskItem> =>
    unwrapTaskPayload(
      await http.get<TaskItem | TaskEnvelope<TaskItem>>(`/tasks/${id}`, {
        signal: options?.signal,
      }),
    ),

  createTask: async (data: CreateTaskInput): Promise<TaskItem> =>
    unwrapTaskPayload(await http.post<TaskItem | TaskEnvelope<TaskItem>>('/tasks', data)),

  updateTask: async (id: string, data: UpdateTaskInput): Promise<TaskItem> =>
    unwrapTaskPayload(
      await http.patch<TaskItem | TaskEnvelope<TaskItem>>(`/tasks/${id}`, data),
    ),

  deleteTask: (id: string): Promise<void> => http.delete<void>(`/tasks/${id}`),

  startTask: async (id: string, data?: TaskActionInput): Promise<TaskItem> =>
    unwrapTaskPayload(
      await http.post<TaskItem | TaskEnvelope<TaskItem>>(`/tasks/${id}/start`, data || {}),
    ),

  completeTask: async (id: string, data?: TaskActionInput): Promise<TaskItem> => {
    if (data?.files && data.files.length > 0) {
      const formData = buildAttachmentFormData(
        { comment: data.comment?.trim() },
        data.files,
      );
      return unwrapTaskPayload(
        await http.post<TaskItem | TaskEnvelope<TaskItem>>(
          `/tasks/${id}/complete`,
          formData,
          { timeout: ATTACHMENT_UPLOAD_LIMITS.multipartTimeoutMs },
        ),
      );
    }

    return unwrapTaskPayload(
      await http.post<TaskItem | TaskEnvelope<TaskItem>>(
        `/tasks/${id}/complete`,
        data || {},
      ),
    );
  },

  uploadAttachments: async (
    taskId: string,
    files: File[],
  ): Promise<AttachmentSummary[]> => {
    const formData = buildAttachmentFormData({}, files);
    return unwrapTaskPayload(
      await http.post<AttachmentSummary[] | TaskEnvelope<AttachmentSummary[]>>(
        `/tasks/${taskId}/attachments`,
        formData,
        { timeout: ATTACHMENT_UPLOAD_LIMITS.multipartTimeoutMs },
      ),
    );
  },

  deleteAttachment: (
    taskId: string,
    attachmentId: string,
  ): Promise<{ deleted: boolean }> =>
    http.delete<{ deleted: boolean }>(
      `/tasks/${taskId}/attachments/${attachmentId}`,
    ),

  getAttachmentDownloadUrl: async (
    taskId: string,
    attachmentId: string,
    options?: RequestOptions,
  ): Promise<SignedAttachmentDownloadResponse> =>
    unwrapTaskPayload(
      await http.get<
        SignedAttachmentDownloadResponse | TaskEnvelope<SignedAttachmentDownloadResponse>
      >(`/tasks/${taskId}/attachments/${attachmentId}/download-url`, {
        signal: options?.signal,
      }),
    ),

  requestExtension: async (
    id: string,
    data: TaskExtensionRequestInput,
  ): Promise<TaskItem> =>
    unwrapTaskPayload(
      await http.post<TaskItem | TaskEnvelope<TaskItem>>(
        `/tasks/${id}/request-extension`,
        data,
      ),
    ),

  getChecklist: async (taskId: string): Promise<TaskChecklistItem[]> =>
    unwrapTaskPayload(
      await http.get<TaskChecklistItem[] | TaskEnvelope<TaskChecklistItem[]>>(
        `/tasks/${taskId}/checklist`,
      ),
    ),

  addChecklistItem: async (
    taskId: string,
    data: CreateChecklistItemInput,
  ): Promise<TaskItem> =>
    unwrapTaskPayload(
      await http.post<TaskItem | TaskEnvelope<TaskItem>>(
        `/tasks/${taskId}/checklist`,
        data,
      ),
    ),

  updateChecklistItem: async (
    taskId: string,
    itemId: string,
    data: UpdateChecklistItemInput,
  ): Promise<TaskItem> =>
    unwrapTaskPayload(
      await http.patch<TaskItem | TaskEnvelope<TaskItem>>(
        `/tasks/${taskId}/checklist/${itemId}`,
        data,
      ),
    ),
};
