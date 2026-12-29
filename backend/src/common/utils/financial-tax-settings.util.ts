export const FINANCIAL_TAX_SETTING_KEY = 'finance.vat';
export interface FinancialTaxRates {
  revenueVatPercent: number;
  costVatPercent: number;
}

export const DEFAULT_FINANCIAL_TAX_RATES: Readonly<FinancialTaxRates> = {
  revenueVatPercent: 8,
  costVatPercent: 10,
};

function isPercent(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

export function isFinancialTaxRates(value: unknown): value is FinancialTaxRates {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rates = value as Partial<FinancialTaxRates>;
  return isPercent(rates.revenueVatPercent) && isPercent(rates.costVatPercent);
}

export function resolveFinancialTaxRates(value: unknown): FinancialTaxRates {
  return isFinancialTaxRates(value)
    ? { revenueVatPercent: value.revenueVatPercent, costVatPercent: value.costVatPercent }
    : { ...DEFAULT_FINANCIAL_TAX_RATES };
}
