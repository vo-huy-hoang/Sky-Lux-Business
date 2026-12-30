import { resolveFinancialTaxRates } from '@/lib/financial-tax-settings';
import { valuateEstimate, buildCostSummaryRows } from '@/lib/estimate-valuation';

describe('Financial tax settings', () => {
  it('uses configured rates in totals and summary rows', () => {
    const rates = { revenueVatPercent: 20, costVatPercent: 5 };
    const costs = [{ quantity: 1, unitPrice: 105, vatRate: 8 }, { quantity: 1, unitPrice: 30, vatRate: 0 }];
    expect(valuateEstimate([{ quantity: 1, unitPrice: 120 }], costs, rates))
      .toMatchObject({ revenueNet: 100, costNet: 130, profit: -30 });
    expect(buildCostSummaryRows(costs, 120, rates)[0]).toMatchObject({
      label: 'Dịch vụ 5%', revenue: 100, cost: 100,
    });
  });

  it('uses defaults for invalid settings', () => {
    expect(resolveFinancialTaxRates({ revenueVatPercent: 8, costVatPercent: 101 }))
      .toEqual({ revenueVatPercent: 8, costVatPercent: 10 });
  });
});
