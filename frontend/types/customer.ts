import { PaginatedResponse } from './api';
import type {
  CustomerType,
  CustomerTypeGroup,
} from '@/lib/customer-classification';

export {
  CUSTOMER_TYPES,
  CUSTOMER_TYPE_GROUPS,
  type CustomerType,
  type CustomerTypeGroup,
} from '@/lib/customer-classification';

export interface CustomerContact {
  id?: string;
  customerId?: string;
  name: string;
  position?: string;
  phone?: string;
  email?: string;
  isPrimary: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomerItem {
  id: string;
  organizationId: string;
  code: string;
  displayCode?: string;
  customerType: CustomerType;
  displayName: string;
  taxCode?: string;
  phone?: string;
  email?: string;
  dateOfBirth?: string;
  address?: string;
  status: string;
  assignedSalesId?: string;
  assignedSales?: {
    id: string;
    fullName: string;
    email: string;
  };
  contacts?: CustomerContact[];
  /** Number of dossiers for this customer. */
  dossierCount?: number;
  /** Purged dossier activity from the last 24 hours (visible to admins). */
  recentlyPurgedDossiers?: {
    count: number;
    latestCode: string;
    latestDeletedAt: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface CreateContactInput {
  name: string;
  position?: string;
  phone?: string;
  email?: string;
  isPrimary?: boolean;
}

export type UpdateContactInput = Partial<CreateContactInput>;

export interface QueryCustomerParams {
  page?: number;
  limit?: number;
  search?: string;
  customerType?: CustomerType;
  customerTypeGroup?: CustomerTypeGroup;
  status?: string;
}

export interface CustomerSummaryMetrics {
  total: number;
  active: number;
  business: number;
  individual: number;
}

export type PaginatedCustomersResponse = PaginatedResponse<CustomerItem> & {
  meta: PaginatedResponse<CustomerItem>['meta'] & {
    summary?: CustomerSummaryMetrics;
  };
};

export type CustomerActivityType =
  | 'CALL'
  | 'QUOTE_SENT'
  | 'CUSTOMER_RESPONSE'
  | 'BROCHURE_SENT'
  | 'NOTE'
  | 'CUSTOMER_CREATED'
  | 'CUSTOMER_UPDATED'
  | 'CUSTOMER_DELETED'
  | 'DOSSIER_CREATED'
  | 'DOSSIER_UPDATED';

export interface CustomerActivityActor {
  id: string;
  fullName: string;
  email?: string;
  avatarUrl?: string;
}

export interface CustomerActivityItem {
  id: string;
  customerId: string;
  type: CustomerActivityType | string;
  title: string;
  description?: string;
  occurredAt: string;
  actorUserId?: string;
  actor?: CustomerActivityActor;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface QueryCustomerActivityParams {
  page?: number;
  limit?: number;
  type?: CustomerActivityType;
  from?: string;
  to?: string;
}

export type PaginatedCustomerActivitiesResponse = PaginatedResponse<CustomerActivityItem>;
