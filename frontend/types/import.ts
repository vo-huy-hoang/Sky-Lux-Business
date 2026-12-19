import { PaginatedResponse } from './api';

export type ImportSessionStatus =
  | 'UPLOADED'
  | 'PROCESSING'
  | 'READY_FOR_REVIEW'
  | 'CONFIRMED'
  | 'FAILED';

export type ImportRowStatus = 'PENDING' | 'VALID' | 'ERROR' | 'IMPORTED';

export interface ImportTemplate {
  id: string;
  code: string;
  name: string;
  templateType: string;
  mappingConfig?: Record<string, any>;
  sampleFileUrl?: string;
  status: string;
}

export interface ImportSession {
  id: string;
  organizationId: string;
  templateId?: string;
  template?: ImportTemplate;
  fileName: string;
  fileUrl: string;
  fileSize: number;
  status: ImportSessionStatus;
  uploadedBy: string;
  uploader?: {
    id: string;
    fullName: string;
    email: string;
  };
  totalRows: number;
  processedRows: number;
  validRows: number;
  errorRows: number;
  summary?: Record<string, any>;
  createdDossiers?: CreatedDossierMetadata[];
  createdAt: string;
  updatedAt: string;
}

export type CustomerContactMissingField = 'customerName' | 'phone' | 'email';

export type ImportRowWarningType =
  | 'DUPLICATE_ACTIVE_DOSSIER'
  | 'MISSING_SCHEDULE_DATE'
  | 'SUPPLIER_LOOKUP_UNAVAILABLE'
  | 'DUPLICATE_CHECK_UNAVAILABLE'
  | 'CUSTOMER_IDENTITY_CONFLICT'
  | 'MISSING_CUSTOMER_CONTACT';

export interface ImportRowWarning {
  type: ImportRowWarningType | (string & {});
  existingDossierId?: string;
  existingDossierCode?: string;
  matchedField?: 'phone' | 'email' | 'both';
  conflictingCustomerNames?: string[];
  missingFields?: CustomerContactMissingField[];
  message: string;
}

export interface ImportRow {
  id: string;
  sessionId: string;
  sheetName: string;
  rowNumber: number;
  rawData: Record<string, any>;
  normalizedData?: Record<string, any> | null;
  status: ImportRowStatus;
  warnings?: ImportRowWarning[];
  hasWarning?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ImportError {
  id: string;
  sessionId: string;
  rowNumber: number;
  columnName?: string;
  errorCode: string;
  errorMessage: string;
  createdAt: string;
}

export interface QueryImportParams {
  page?: number;
  limit?: number;
  status?: string;
}

export type PaginatedImportRowsResponse = PaginatedResponse<ImportRow>;

export type PaginatedImportErrorsResponse = PaginatedResponse<ImportError>;

export interface UploadImportInput {
  file: File;
  templateType?: string;
  templateId?: string;
}

export interface UpdateImportRowInput {
  rawData: Record<string, any>;
}

export type CreatedDossierStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'IN_REVIEW'
  | 'NEED_CHANGES'
  | 'RESUBMITTED'
  | 'EDITING'
  | 'APPROVED'
  | 'COMPLETED'
  | 'LOCKED'
  | 'CANCELLED'
  | 'REJECTED'
  | 'SUPERSEDED'
  | 'DELETED'
  | (string & {});

export interface CreatedDossierMetadata {
  dossierId: string;
  code: string;
  displayCode?: string;
  status?: CreatedDossierStatus;
  customerName?: string;
  totalRevenue?: number;
  totalCost?: number;
  hasDuplicateWarning?: boolean;
}

export interface ConfirmImportResponse {
  message: string;
  importedRowsCount: number;
  createdDossiers?: CreatedDossierMetadata[];
  sentToOperations?: boolean;
  underReview?: boolean;
}

export type FinancialReconciliationStatus =
  | 'MATCHED'
  | 'ROUNDING_TOLERANCE'
  | 'MISMATCH';

export interface FinancialReconciliation {
  calculatedRevenue: number;
  calculatedCost: number;
  calculatedGrossProfit: number;
  calculatedProfitMarginPercent: number;
  revenueDelta: number;
  costDelta: number;
  profitDelta: number;
  status: FinancialReconciliationStatus;
  warnings: string[];
}

export interface SupplierResolutionItem {
  name: string;
  status: 'EXISTING' | 'NEW_TO_BE_CREATED';
  id?: string;
}

export interface CustomerBudgetCostLine {
  stt: number;
  categoryName: string;
  description: string;
  supplierName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  vatRate: number;
  multiplier: number;
  sourceAmount?: number;
  calculatedAmount?: number;
  isTamperedFormula?: boolean;
  isMissingDescription?: boolean;
  serviceCategoryCode: string;
  sortOrder: number;
  note?: string;
  supplierId?: string;
}

export interface CustomerBudgetRevenueLine {
  passengerTypeCode: string;
  description: string;
  quantity: number;
  unitCode: string;
  unitPrice: number;
  vatRate: number;
  sortOrder: number;
}
