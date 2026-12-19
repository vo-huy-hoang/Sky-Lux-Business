import { PaginatedResponse } from './api';
import { AttachmentSummary } from './attachment';

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'WAITING' | 'COMPLETED' | 'CANCELLED';

export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface TaskChecklistItem {
  id?: string;
  title: string;
  isCompleted: boolean;
  completedAt?: string;
  sortOrder?: number;
}

export interface TaskDossier {
  id: string;
  code?: string;
  displayCode?: string;
  name?: string;
  route?: string;
  customer?: {
    id?: string;
    code?: string;
    displayCode?: string;
    displayName?: string;
  };
}

export interface TaskAssignee {
  id: string;
  fullName?: string;
  avatarUrl?: string;
}

export interface TaskKpiTarget {
  id: string;
  metricCode: string;
  metricName?: string;
  periodType: string;
  periodStart: string;
  periodEnd: string;
  targetValue: number;
}

export interface TaskItem {
  id: string;
  organizationId?: string;
  dossierId?: string;
  kpiTargetId?: string | null;
  title: string;
  description?: string;
  createdBy?: string;
  assignedTo?: string;
  priority: TaskPriority;
  status: TaskStatus;
  progressPercent: number;
  startAt?: string;
  dueAt?: string;
  completedAt?: string;
  completionNote?: string | null;
  createdAt?: string;
  updatedAt?: string;
  dossier?: TaskDossier;
  kpiTarget?: TaskKpiTarget;
  assignee?: TaskAssignee;
  checklistItems?: TaskChecklistItem[];
  attachments?: AttachmentSummary[];
}

export interface QueryTaskParams {
  page?: number;
  limit?: number;
  search?: string;
  dossierId?: string;
  kpiTargetId?: string;
  assignedTo?: string;
  status?: TaskStatus;
}

export type PaginatedTasksResponse = PaginatedResponse<TaskItem>;

export interface CreateTaskInput {
  dossierId?: string;
  kpiTargetId?: string | null;
  title: string;
  description?: string;
  assignedTo?: string;
  priority?: TaskPriority;
  startAt?: string;
  dueAt?: string;
  checklistItems?: TaskChecklistItem[];
}

export interface UpdateTaskInput extends Partial<CreateTaskInput> {
  status?: TaskStatus;
  progressPercent?: number;
  completedAt?: string;
}

export interface TaskActionInput {
  comment?: string;
  reasonCode?: string;
  metadata?: Record<string, unknown>;
  files?: File[];
}

export interface TaskExtensionRequestInput {
  dueDate: string;
  reason?: string;
}

export interface CreateChecklistItemInput {
  title: string;
  sortOrder?: number;
}

export interface UpdateChecklistItemInput {
  title?: string;
  isCompleted?: boolean;
  sortOrder?: number;
}
