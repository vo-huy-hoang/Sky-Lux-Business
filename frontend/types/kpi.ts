import { PaginatedResponse } from './api';
import { AttachmentSummary } from './attachment';

export enum KpiMetric {
  REVENUE = 'REVENUE',
  PROFIT = 'PROFIT',
  DOSSIER_COUNT = 'DOSSIER_COUNT',
  CLOSE_RATE = 'CLOSE_RATE',
}

export enum KpiCrmFormula {
  REVENUE = 'REVENUE',
  PROFIT = 'PROFIT',
  DOSSIER_COUNT = 'DOSSIER_COUNT',
  CLOSE_RATE = 'CLOSE_RATE',
  CUSTOMER_COUNT = 'CUSTOMER_COUNT',
  SUPPLIER_COUNT = 'SUPPLIER_COUNT',
}

export type KpiCustomerSegment = 'INDIVIDUAL' | 'COMPANY' | 'ORGANIZATION';

export interface KpiScopeFilters {
  customerTypes?: KpiCustomerSegment[];
  businessLineIds?: string[];
  marketTypeIds?: string[];
  supplierTypeIds?: string[];
  dossierStatuses?: string[];
}

export enum KpiMetricCategory {
  FINANCIAL = 'FINANCIAL',
  PARTNER_CUSTOMER = 'PARTNER_CUSTOMER',
  ACTIVITY = 'ACTIVITY',
}

export enum KpiValueFormat {
  CURRENCY = 'CURRENCY',
  PERCENT = 'PERCENT',
  COUNT = 'COUNT',
}

export enum KpiCalculationMode {
  AUTO_CRM = 'AUTO_CRM',
  TASK_DRIVEN = 'TASK_DRIVEN',
  MANUAL = 'MANUAL',
}

export interface KpiMetricMetaSummary {
  code: string;
  name: string;
  category: KpiMetricCategory;
  unitLabel: string;
  valueFormat: KpiValueFormat;
  calculationMode: KpiCalculationMode;
  systemFormulaKey?: string | null;
  scopeFilters?: KpiScopeFilters | null;
  isSystem: boolean;
  isActive: boolean;
}

export interface KpiMetricDefinition extends KpiMetricMetaSummary {
  id: string;
  organizationId: string;
  description?: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateKpiMetricDto {
  code?: string;
  name: string;
  description?: string;
  category: KpiMetricCategory;
  unitLabel: string;
  valueFormat: KpiValueFormat;
  calculationMode: KpiCalculationMode;
  systemFormulaKey?: KpiCrmFormula | KpiMetric;
  scopeFilters?: KpiScopeFilters | null;
  isActive?: boolean;
  sortOrder?: number;
}

export interface UpdateKpiMetricDto {
  name?: string;
  description?: string;
  category?: KpiMetricCategory;
  unitLabel?: string;
  valueFormat?: KpiValueFormat;
  calculationMode?: KpiCalculationMode;
  systemFormulaKey?: KpiCrmFormula | KpiMetric;
  scopeFilters?: KpiScopeFilters | null;
  isActive?: boolean;
  sortOrder?: number;
}

export enum KpiPeriodType {
  MONTHLY = 'MONTHLY',
  QUARTERLY = 'QUARTERLY',
  YEARLY = 'YEARLY',
}

export enum KpiTargetSource {
  COMPANY_ASSIGNED = 'COMPANY_ASSIGNED',
  SELF_SET = 'SELF_SET',
}

export interface KpiTarget {
  id: string;
  organizationId: string;
  userId: string;
  metricCode: KpiMetric | string;
  periodType: KpiPeriodType;
  periodStart: string;
  periodEnd: string;
  targetValue: number;
  source?: KpiTargetSource;
  scopeFilters?: KpiScopeFilters | null;
  scopeKey?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
  metricMeta?: KpiMetricMetaSummary;
  user?: {
    id: string;
    fullName: string;
    email: string;
    departmentId?: string;
  };
}

export interface KpiResultData {
  target: KpiTarget;
  actualValue: number;
  achievementRate: number;
  isLocked?: boolean;
  attachmentCount?: number;
}

export interface KpiAssignee {
  id: string;
  fullName: string;
  email: string;
  employeeCode: string;
}

export type PaginatedKpisResponse = PaginatedResponse<KpiResultData>;

export interface KpisMeResponse {
  data: KpiResultData[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface QueryKpisDto {
  periodType?: KpiPeriodType | `${KpiPeriodType}`;
  periodStart?: string;
  periodEnd?: string;
  departmentId?: string;
  userId?: string;
  page?: number;
  pageSize?: number;
  date?: string;
}

export interface CreateKpiTargetDto {
  metricCode: KpiMetric | string;
  periodType: KpiPeriodType;
  periodStart: string;
  periodEnd: string;
  userId?: string;
  source?: KpiTargetSource;
  scopeFilters?: KpiScopeFilters | null;
  targetValue: number;
}

export interface UpdateKpiTargetDto {
  metricCode?: KpiMetric | string;
  periodType?: KpiPeriodType;
  periodStart?: string;
  periodEnd?: string;
  userId?: string;
  source?: KpiTargetSource;
  scopeFilters?: KpiScopeFilters | null;
  targetValue?: number;
}

export type KpiEvidenceType =
  | 'ESTIMATE_DOSSIERS'
  | 'DOSSIERS'
  | 'CUSTOMERS'
  | 'SUPPLIERS'
  | 'MANUAL'
  | 'TASK_DRIVEN';

export interface KpiEvidenceDossierItem {
  kind: 'DOSSIER';
  id: string;
  estimateId?: string;
  code: string;
  name: string;
  customerName?: string | null;
  customerType?: KpiCustomerSegment | null;
  businessLineName?: string | null;
  marketTypeName?: string | null;
  status: string;
  approvedAt?: string | null;
  createdAt: string;
  revenueNet?: number;
  profit?: number;
  isWon?: boolean;
  contributedValue: number;
}

export interface KpiEvidenceCustomerItem {
  kind: 'CUSTOMER';
  id: string;
  code: string;
  name: string;
  customerType: KpiCustomerSegment;
  phone?: string | null;
  email?: string | null;
  status: string;
  createdAt: string;
  contributedValue: number;
}

export interface KpiEvidenceSupplierItem {
  kind: 'SUPPLIER';
  id: string;
  code: string;
  name: string;
  supplierTypeName?: string | null;
  phone?: string | null;
  email?: string | null;
  status: string;
  createdAt: string;
  contributedValue: number;
}

export interface KpiEvidenceCompletionItem {
  kind: 'COMPLETION';
  id: string;
  completedAt: string;
  incrementBy: number;
  note?: string | null;
  source: 'ONE_CLICK' | 'TASK';
  actorName?: string | null;
  taskId?: string | null;
  taskTitle?: string | null;
  contributedValue: number;
  attachments?: AttachmentSummary[];
}

export type KpiEvidenceItem =
  | KpiEvidenceDossierItem
  | KpiEvidenceCustomerItem
  | KpiEvidenceSupplierItem
  | KpiEvidenceCompletionItem;

export interface KpiTargetEvidenceResponse {
  data: {
    target: KpiTarget;
    evidenceType: KpiEvidenceType;
    items: KpiEvidenceItem[];
    summary: {
      totalCount: number;
      wonCount?: number;
      totalValue: number;
      recordedActualValue: number;
      isLocked: boolean;
    };
  };
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface UpdateManualKpiActualDto {
  actualValue?: number;
  incrementBy?: number;
}

export interface ToggleKpiResultLockDto {
  isLocked: boolean;
}

export interface CompleteKpiTargetDto {
  incrementBy?: number;
  note?: string;
  files?: File[];
}
