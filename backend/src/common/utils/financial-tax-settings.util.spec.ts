import { isFinancialTaxRates, resolveFinancialTaxRates } from './financial-tax-settings.util';
import { valuateEstimate, reconcileEstimateValuation } from './estimate-valuation.util';

describe('Financial tax settings', () => {
  it('validates both rates and falls back for incomplete or invalid values', () => {
    for (const value of [null, {}, { revenueVatPercent: '8', costVatPercent: 10 },
      { revenueVatPercent: 8, costVatPercent: -1 }, { revenueVatPercent: 101, costVatPercent: 10 }]) {
      expect(isFinancialTaxRates(value)).toBe(false);
      expect(resolveFinancialTaxRates(value)).toEqual({ revenueVatPercent: 8, costVatPercent: 10 });
    }
    expect(isFinancialTaxRates({ revenueVatPercent: 0, costVatPercent: 100 })).toBe(true);
  });

  it('applies organization rates independently and preserves non-taxable costs', () => {
    const rates = { revenueVatPercent: 20, costVatPercent: 5 };
    const revenue = [{ quantity: 1, unitPrice: 120 }];
    const costs = [{ quantity: 1, unitPrice: 105, vatRate: 8 }, { quantity: 1, unitPrice: 30, vatRate: 0 }];
    const result = valuateEstimate(revenue, costs, rates);
    expect(result.revenueNet).toBe(100);
    expect(result.costNet).toBe(130);
    expect(result.profit).toBe(-30);
    expect(reconcileEstimateValuation(revenue, costs, {}, rates).valuation).toEqual(result);
  });
});
