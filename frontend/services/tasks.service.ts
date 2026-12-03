import { http, RequestOptions } from '@/lib/http-transport';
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

export const tasksService = {
  getTasks: (params?: QueryTaskParams, options?: RequestOptions): Promise<PaginatedTasksResponse> =>
    http.getPaginated<TaskItem>('/tasks', {
      params,
      signal: options?.signal,
    }),

  getTask: (id: string, options?: RequestOptions): Promise<TaskItem> =>
    http.get<TaskItem>(`/tasks/${id}`, { signal: options?.signal }),

  createTask: (data: CreateTaskInput): Promise<TaskItem> =>
    http.post<TaskItem>('/tasks', data),

  updateTask: (id: string, data: UpdateTaskInput): Promise<TaskItem> =>
    http.patch<TaskItem>(`/tasks/${id}`, data),

  deleteTask: (id: string): Promise<void> => http.delete<void>(`/tasks/${id}`),

  startTask: (id: string, data?: TaskActionInput): Promise<TaskItem> =>
    http.post<TaskItem>(`/tasks/${id}/start`, data || {}),

  completeTask: (id: string, data?: TaskActionInput): Promise<TaskItem> =>
    http.post<TaskItem>(`/tasks/${id}/complete`, data || {}),

  requestExtension: (id: string, data: TaskExtensionRequestInput): Promise<TaskItem> =>
    http.post<TaskItem>(`/tasks/${id}/request-extension`, data),

  getChecklist: (taskId: string): Promise<TaskChecklistItem[]> =>
    http.get<TaskChecklistItem[]>(`/tasks/${taskId}/checklist`),

  addChecklistItem: (taskId: string, data: CreateChecklistItemInput): Promise<TaskItem> =>
    http.post<TaskItem>(`/tasks/${taskId}/checklist`, data),

  updateChecklistItem: (
    taskId: string,
    itemId: string,
    data: UpdateChecklistItemInput,
  ): Promise<TaskItem> =>
    http.patch<TaskItem>(`/tasks/${taskId}/checklist/${itemId}`, data),
};
