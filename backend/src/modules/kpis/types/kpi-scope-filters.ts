import * as crypto from 'crypto';
import { CustomerType, DossierStatus } from '../../../common/enums';

export interface KpiScopeFilters {
  customerTypes?: CustomerType[];
  businessLineIds?: string[];
  marketTypeIds?: string[];
  supplierTypeIds?: string[];
  dossierStatuses?: DossierStatus[];
}

function uniqueSorted(values?: string[]): string[] | undefined {
  if (!Array.isArray(values)) return undefined;
  const cleaned = Array.from(
    new Set(
      values
        .map((v) => (typeof v === 'string' ? v.trim() : ''))
        .filter(Boolean),
    ),
  ).sort();
  return cleaned.length > 0 ? cleaned : undefined;
}

export function normalizeScopeFilters(
  raw?: KpiScopeFilters | null,
): KpiScopeFilters | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const normalized: KpiScopeFilters = {};
  const customerTypes = uniqueSorted(raw.customerTypes) as
    CustomerType[] | undefined;
  const businessLineIds = uniqueSorted(raw.businessLineIds);
  const marketTypeIds = uniqueSorted(raw.marketTypeIds);
  const supplierTypeIds = uniqueSorted(raw.supplierTypeIds);
  const dossierStatuses = uniqueSorted(raw.dossierStatuses) as
    DossierStatus[] | undefined;

  if (customerTypes) normalized.customerTypes = customerTypes;
  if (businessLineIds) normalized.businessLineIds = businessLineIds;
  if (marketTypeIds) normalized.marketTypeIds = marketTypeIds;
  if (supplierTypeIds) normalized.supplierTypeIds = supplierTypeIds;
  if (dossierStatuses) normalized.dossierStatuses = dossierStatuses;

  return Object.keys(normalized).length > 0 ? normalized : null;
}

export function computeScopeKey(raw?: KpiScopeFilters | null): string {
  const normalized = normalizeScopeFilters(raw);
  if (!normalized) {
    return '';
  }
  const canonical = JSON.stringify({
    customerTypes: normalized.customerTypes ?? [],
    businessLineIds: normalized.businessLineIds ?? [],
    marketTypeIds: normalized.marketTypeIds ?? [],
    supplierTypeIds: normalized.supplierTypeIds ?? [],
    dossierStatuses: normalized.dossierStatuses ?? [],
  });
  return crypto
    .createHash('sha256')
    .update(canonical)
    .digest('hex')
    .slice(0, 32);
}

export function resolveEffectiveScopeFilters(
  targetFilters?: KpiScopeFilters | null,
  definitionFilters?: KpiScopeFilters | null,
): KpiScopeFilters | null {
  return (
    normalizeScopeFilters(targetFilters) ??
    normalizeScopeFilters(definitionFilters) ??
    null
  );
}
