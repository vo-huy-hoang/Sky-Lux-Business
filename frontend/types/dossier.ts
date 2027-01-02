import { PaginatedResponse } from './api';

export interface DossierCommentUser {
  id: string;
  fullName: string;
  email?: string;
  avatarUrl?: string;
}

export interface DossierComment {
  id: string;
  organizationId: string;
  dossierId: string;
  userId: string;
  content: string;
  parentId?: string | null;
  createdAt: string;
  updatedAt: string;
  user?: DossierCommentUser;
}

export interface DossierCommentsMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface DossierCommentsResponse {
  data: DossierComment[];
  meta: DossierCommentsMeta;
}

export interface CreateCommentPayload {
  content: string;
  parentId?: string;
}

export type DossierChangeRequestStatus = 'OPEN' | 'RESPONDED';

export interface DossierChangeRequestUser {
  id: string;
  fullName: string;
}

export interface DossierChangeRequest {
  id: string;
  dossierId: string;
  requestText: string;
  responseText?: string | null;
  status: DossierChangeRequestStatus;
  requestedAt: string;
  respondedAt?: string | null;
  requester?: DossierChangeRequestUser;
  responder?: DossierChangeRequestUser;
}

export interface DossierChangeRequestsResponse {
  data: DossierChangeRequest[];
  meta: { total: number };
}

export interface RespondChangeRequestPayload {
  responseText: string;
}

export interface QueryCommentParams {
  page?: number;
  pageSize?: number;
  search?: string;
}

export interface DossierItem {
  id: string;
  code: string;
  displayCode?: string;
  name: string;
  customerId: string;
  customerName?: string;
  businessLineId?: string;
  marketTypeId?: string;
  businessLineName?: string;
  marketTypeName?: string;
  businessLine?: {
    id?: string;
    code?: string;
    name?: string;
  };
  marketType?: {
    id?: string;
    code?: string;
    name?: string;
  };
  salesUserId?: string;
  operatorUserId?: string;
  createdBy?: string;
  route?: string;
  startDate?: string;
  endDate?: string;
  lockedAt?: string | null;
  revenueRecognitionDate?: string | null;
  tourDuration?: string;
  note?: string | null;
  status: string;
  version?: number;
  priority?: string;
  customer?: {
    id: string;
    code: string;
    displayCode?: string;
    displayName: string;
    phone?: string | null;
    email?: string | null;
    taxCode?: string;
  };
  salesUser?: {
    id: string;
    fullName: string;
    email: string;
  };
  operatorUser?: {
    id: string;
    fullName: string;
    email: string;
  };
  estimates?: Array<{
    id?: string;
    totalRevenue?: number;
    totalCost?: number;
    netProfit?: number;
  }>;
  hasPayments?: boolean;
  totalPaid?: number;
  deletedAt?: string | null;
  deletionReason?: string | null;
  deletedByUser?: {
    id: string;
    fullName: string;
    email: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface QueryDossierParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  statuses?: string[];
  departureDateFrom?: string;
  departureDateTo?: string;
  scheduleFrom?: string;
  scheduleTo?: string;
  unscheduledOnly?: boolean;
  priority?: string;
  salesUserId?: string;
}

export interface DossierSummaryMetrics {
  total: number;
  waiting: number;
  approved: number;
  needsChanges: number;
}

export type PaginatedDossiersResponse = PaginatedResponse<DossierItem> & {
  meta: PaginatedResponse<DossierItem>['meta'] & {
    summary?: DossierSummaryMetrics;
  };
};
