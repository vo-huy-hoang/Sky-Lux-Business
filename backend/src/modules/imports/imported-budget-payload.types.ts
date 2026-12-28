import { PriorityLevel } from '../../common/enums';
import {
  CUSTOMER_BUDGET_FORMAT,
  CustomerBudgetLine,
  FinancialReconciliation,
  ParsedCustomerBudgetRow,
} from './customer-budget.parser';
import type { CustomerContactMissingField } from './customer-contact-policy';

export type ReconciliationResolution =
  'USE_CALCULATED_LINES' | 'USE_CALCULATED_ITEMS' | 'PRESERVE_EXCEL_SUMMARY';

export type ImportStagingWarning =
  | {
      type: 'DUPLICATE_ACTIVE_DOSSIER';
      existingDossierId: string;
      existingDossierCode: string;
      message: string;
    }
  | {
      type: 'MISSING_SCHEDULE_DATE';
      message: string;
    }
  | {
      type: 'SUPPLIER_LOOKUP_UNAVAILABLE';
      message: string;
    }
  | {
      type: 'DUPLICATE_CHECK_UNAVAILABLE';
      message: string;
    }
  | {
      type: 'CUSTOMER_IDENTITY_CONFLICT';
      message: string;
      matchedField?: 'phone' | 'email' | 'both';
      conflictingCustomerIds?: string[];
      conflictingCustomerNames?: string[];
    }
  | {
      type: 'MISSING_CUSTOMER_CONTACT';
      message: string;
      missingFields?: CustomerContactMissingField[];
    }
  | {
      type: 'MISSING_REQUIRED_CUSTOMER_FIELDS';
      message: string;
      missingFields: CustomerContactMissingField[];
    }
  | {
      type: 'INVALID_MARKET_TYPE';
      message: string;
    };

export interface ImportedRevenueLine {
  description: string;
  passengerTypeCode?: string;
  quantity: number;
  multiplier?: number;
  unitCode?: string;
  unitPrice: number;
  vatRate?: number;
  sortOrder?: number;
}

export interface ImportedBudgetSourceSummary {
  totalRevenue?: number;
  totalCost?: number;
  totalProfit?: number;
  profitRate?: number;
}

export interface ImportedSupplierResolutionItem {
  name: string;
  status: 'EXISTING' | 'NEW_TO_BE_CREATED';
  id?: string;
}

export interface ImportedCustomerResolution {
  status: 'EXISTING' | 'NEW_TO_BE_CREATED';
  id?: string;
  code?: string;
  name?: string;
}

/**
 * Typed raw staging payload for customer-budget imports (including staging edits
 * such as `__reconciliationResolution` written by the preview UI).
 */
export interface ImportedBudgetPayload
  extends Partial<ParsedCustomerBudgetRow>, Record<string, any> {
  __importFormat: typeof CUSTOMER_BUDGET_FORMAT;
  __reconciliationResolution?: ReconciliationResolution;
}

/**
 * Typed normalized staging payload persisted on `ImportRow.normalizedData`
 * and consumed transactionally by `ImportsService.confirm`.
 */
export interface ImportedNormalizedDossierPayload {
  code?: string;
  name: string;
  customerId?: string;
  customerStatus?: 'EXISTING' | 'NEW_TO_BE_CREATED';
  customerCode?: string;
  customerResolution?: ImportedCustomerResolution;
  route?: string;
  startDate?: string;
  endDate?: string;
  revenueRecognitionDate?: string;
  tourDuration?: string;
  priority?: PriorityLevel;
  customerName?: string;
  phone?: string;
  email?: string;
  dateOfBirth?: string;
  warnings?: ImportStagingWarning[];
  hasWarning?: boolean;
  importFormat?: typeof CUSTOMER_BUDGET_FORMAT | (string & {});
  businessLineCode?: string;
  businessLineName?: string;
  marketTypeCode?: string;
  marketTypeName?: string;
  revenueLines?: ImportedRevenueLine[];
  costLines?: CustomerBudgetLine[];
  sourceSummary?: ImportedBudgetSourceSummary;
  financialReconciliation?: FinancialReconciliation;
  reconciliationResolution?: ReconciliationResolution;
  supplierResolution?: ImportedSupplierResolutionItem[];
  totalRevenue?: number;
  totalCost?: number;
  [key: string]: any;
}

export function resolveReconciliationResolution(
  normalized?: Partial<ImportedNormalizedDossierPayload> | null,
  raw?: Partial<ImportedBudgetPayload> | Record<string, any> | null,
): ReconciliationResolution | undefined {
  return (
    normalized?.reconciliationResolution ??
    raw?.__reconciliationResolution ??
    raw?.reconciliationResolution
  );
}
