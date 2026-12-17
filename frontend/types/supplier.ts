import { PaginatedResponse } from './api';

export type SupplierStatus = 'ACTIVE' | 'INACTIVE' | 'LOCKED';

export interface SupplierType {
  id: string;
  code: string;
  name: string;
  description?: string;
  status: string;
  sortOrder: number;
}

export interface SupplierAssignedSales {
  id: string;
  fullName: string;
  email?: string;
  employeeCode?: string;
}

export interface SupplierItem {
  id: string;
  organizationId: string;
  supplierTypeId?: string | null;
  supplierTypeName?: string;
  supplierType?: SupplierType;
  assignedSalesId?: string | null;
  assignedSales?: SupplierAssignedSales | null;
  code: string;
  name: string;
  taxCode?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  paymentTerms?: string;
  status: SupplierStatus;
  totalAmount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSupplierInput {
  code: string;
  name: string;
  supplierTypeId?: string;
  supplierTypeName?: string;
  taxCode?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  paymentTerms?: string;
  status?: SupplierStatus;
  assignedSalesId?: string | null;
}

export type UpdateSupplierInput = Partial<CreateSupplierInput>;

export interface BatchCreateSuppliersInput {
  suppliers: CreateSupplierInput[];
}

export interface BatchCreateSuppliersResponse {
  total: number;
  imported: number;
  items?: SupplierItem[];
}

export interface QuerySupplierParams {
  page?: number;
  limit?: number;
  pageSize?: number;
  search?: string;
  status?: SupplierStatus | string;
  supplierTypeId?: string;
  assignedSalesId?: string;
}

export type PaginatedSuppliersResponse = PaginatedResponse<SupplierItem>;

export interface SupplierDossierHistoryItem {
  dossierId: string;
  dossierCode: string;
  dossierTitle: string;
  departureDate?: string;
  status: string;
  operatorOrSalesName?: string;
  lineCount: number;
  totalCost: number;
}

export interface QuerySupplierDossiersParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  completedOnly?: boolean;
}

export type PaginatedSupplierDossiersResponse = PaginatedResponse<SupplierDossierHistoryItem>;
