import { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { DossierStatus } from '../../common/enums';
import { DEFAULT_FINANCIAL_TAX_RATES, FINANCIAL_TAX_SETTING_KEY } from '../../common/utils/financial-tax-settings.util';

/**
 * Canonical SQL fragments shared across FinancialReadModelService,
 * Dashboards, Reports, KPIs, Estimates, Suppliers, and Customers.
 *
 * Single source of truth for:
 * 1. Latest non-deleted APPROVED estimate per dossier (zero multi-revision double-counting)
 * 2. Post-approval dossier statuses eligible for realized revenue/cost/KPI counts
 * 3. Revenue and cost VAT divisors in PostgreSQL matching EstimateValuation
 */

export const COUNTABLE_POST_APPROVAL_DOSSIER_STATUSES = [
  DossierStatus.APPROVED,
  DossierStatus.COMPLETED,
  DossierStatus.LOCKED,
] as const;

export function applyCountablePostApprovalDossierFilter<
  T extends ObjectLiteral,
>(qb: SelectQueryBuilder<T>, dossierAlias = 'dossier'): SelectQueryBuilder<T> {
  return qb.andWhere(
    `${dossierAlias}.status IN (:...countableDossierStatuses)`,
    {
      countableDossierStatuses: [...COUNTABLE_POST_APPROVAL_DOSSIER_STATUSES],
    },
  );
}

export function applyApprovedAtPeriodFilter<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  startUtc: Date,
  endUtc: Date,
  estimateAlias = 'estimate',
): SelectQueryBuilder<T> {
  return qb
    .andWhere(`${estimateAlias}.approvedAt IS NOT NULL`)
    .andWhere(
      `${estimateAlias}.approvedAt >= :periodStart AND ${estimateAlias}.approvedAt <= :periodEnd`,
      { periodStart: startUtc, periodEnd: endUtc },
    );
}

export const LATEST_APPROVED_ESTIMATE_SUBQUERY = `(
  SELECT latest.id
  FROM estimates latest
  WHERE latest.dossier_id = dossier.id
    AND latest.organization_id = :organizationId
    AND latest.status = :approvedEstimateStatus
    AND latest.deleted_at IS NULL
  ORDER BY latest.version_no DESC, latest.approved_at DESC NULLS LAST, latest.created_at DESC
  LIMIT 1
)`;

export function latestApprovedEstimateJoinCondition(
  dossierAlias = 'dossier',
  estimateAlias = 'estimate',
): string {
  return `${estimateAlias}.status = :approvedEstimateStatus AND ${estimateAlias}.id = (
    SELECT latest.id
    FROM estimates latest
    WHERE latest.dossier_id = ${dossierAlias}.id
      AND latest.organization_id = :organizationId
      AND latest.status = :approvedEstimateStatus
      AND latest.deleted_at IS NULL
    ORDER BY latest.version_no DESC, latest.approved_at DESC NULLS LAST, latest.created_at DESC
    LIMIT 1
  )`;
}

/**
 * Canonical workbook gross expression stored on `estimate_revenue_lines` / `estimate_cost_lines`.
 */
export function WORKBOOK_GROSS_SQL(alias = 'line'): string {
  return `COALESCE(${alias}.net_amount, 0)`;
}

/**
 * Resolve the current organization's configured percentage. JSON values are
 * checked before casting so legacy or manually edited settings cannot break reports.
 * All callers bind :organizationId. The uncorrelated subquery is evaluated once per query.
 */
function taxDivisorSql(field: 'revenueVatPercent' | 'costVatPercent', fallback: number): string {
  return `(1 + COALESCE((
    SELECT CASE WHEN jsonb_typeof(tax_setting.value -> 'revenueVatPercent') = 'number'
      AND jsonb_typeof(tax_setting.value -> 'costVatPercent') = 'number'
      THEN CASE WHEN (tax_setting.value ->> 'revenueVatPercent')::numeric BETWEEN 0 AND 100
        AND (tax_setting.value ->> 'costVatPercent')::numeric BETWEEN 0 AND 100
        THEN (tax_setting.value ->> '${field}')::numeric ELSE ${fallback} END
      ELSE ${fallback} END
    FROM organization_settings tax_setting
    WHERE tax_setting.organization_id = :organizationId
      AND tax_setting.key = '${FINANCIAL_TAX_SETTING_KEY}'
      AND tax_setting.deleted_at IS NULL
    LIMIT 1
  ), ${fallback}) / 100.0)`;
}

export function VALUED_REVENUE_NET_SQL(alias = 'line'): string {
  return `(COALESCE(${alias}.net_amount, 0) / ${taxDivisorSql('revenueVatPercent', DEFAULT_FINANCIAL_TAX_RATES.revenueVatPercent)})`;
}

export function VALUED_COST_NET_SQL(alias = 'line'): string {
  return `(CASE WHEN COALESCE(${alias}.vat_rate, 0) > 0 THEN COALESCE(${alias}.net_amount, 0) / ${taxDivisorSql('costVatPercent', DEFAULT_FINANCIAL_TAX_RATES.costVatPercent)} ELSE COALESCE(${alias}.net_amount, 0) END)`;
}

/**
 * Safe PostgreSQL `TO_CHAR(... AT TIME ZONE ...)` expression for month bucketing.
 */
export function zonedMonthKeySql(
  columnSql: string,
  timeZone = 'Asia/Ho_Chi_Minh',
): string {
  // Whitelist IANA timezone characters to prevent SQL injection if caller passes dynamic zone
  const safeTz = /^[A-Za-z0-9_/+.-]+$/.test(timeZone)
    ? timeZone
    : 'Asia/Ho_Chi_Minh';
  return `TO_CHAR((${columnSql} AT TIME ZONE '${safeTz}'), 'YYYY-MM')`;
}
