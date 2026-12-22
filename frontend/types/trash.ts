export type TrashEntityType =
  | 'users'
  | 'customers'
  | 'contacts'
  | 'suppliers'
  | 'departments'
  | 'organizations'
  | 'tasks'
  | 'documents'
  | 'attachments'
  | 'reports'
  | 'estimates';

export type TrashParentEntityType = 'dossiers' | TrashEntityType;

export interface TrashItem {
  id: string;
  name: string;
  details?: string;
  relatedName?: string;
  deletedAt: string;
  canRestore: boolean;
  restoreBlockedReason?: string;
  parentArchivedEntity?: TrashParentEntityType;
}

export interface TrashResponse {
  data: TrashItem[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface TrashRestoreAllResponse {
  total: number;
  restored: number;
  failed: number;
  failures: Array<{ id: string; message: string }>;
  omittedFailureDetails: number;
}
