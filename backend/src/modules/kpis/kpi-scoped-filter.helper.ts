import { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { KpiScopeFilters } from './types/kpi-scope-filters';

/**
 * Shared TypeORM predicate adapter used by both live KPI evaluation and Ticket 03 evidence queries.
 */
export function applyDossierScopeFilters<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  dossierAlias: string,
  filters?: KpiScopeFilters | null,
): SelectQueryBuilder<T> {
  if (!filters) {
    return qb;
  }

  if (filters.customerTypes && filters.customerTypes.length > 0) {
    qb.innerJoin(`${dossierAlias}.customer`, 'scopeCustomer').andWhere(
      'scopeCustomer.customerType IN (:...scopeCustomerTypes)',
      { scopeCustomerTypes: filters.customerTypes },
    );
  }

  if (filters.businessLineIds && filters.businessLineIds.length > 0) {
    qb.andWhere(
      `${dossierAlias}.businessLineId IN (:...scopeBusinessLineIds)`,
      {
        scopeBusinessLineIds: filters.businessLineIds,
      },
    );
  }

  if (filters.marketTypeIds && filters.marketTypeIds.length > 0) {
    qb.andWhere(`${dossierAlias}.marketTypeId IN (:...scopeMarketTypeIds)`, {
      scopeMarketTypeIds: filters.marketTypeIds,
    });
  }

  if (filters.dossierStatuses && filters.dossierStatuses.length > 0) {
    qb.andWhere(`${dossierAlias}.status IN (:...scopeDossierStatuses)`, {
      scopeDossierStatuses: filters.dossierStatuses,
    });
  }

  return qb;
}

export function applyCustomerScopeFilters<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  customerAlias: string,
  filters?: KpiScopeFilters | null,
): SelectQueryBuilder<T> {
  if (filters?.customerTypes && filters.customerTypes.length > 0) {
    qb.andWhere(`${customerAlias}.customerType IN (:...scopeCustomerTypes)`, {
      scopeCustomerTypes: filters.customerTypes,
    });
  }
  return qb;
}

export function applySupplierScopeFilters<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  supplierAlias: string,
  filters?: KpiScopeFilters | null,
): SelectQueryBuilder<T> {
  if (filters?.supplierTypeIds && filters.supplierTypeIds.length > 0) {
    qb.andWhere(
      `${supplierAlias}.supplierTypeId IN (:...scopeSupplierTypeIds)`,
      {
        scopeSupplierTypeIds: filters.supplierTypeIds,
      },
    );
  }
  return qb;
}
