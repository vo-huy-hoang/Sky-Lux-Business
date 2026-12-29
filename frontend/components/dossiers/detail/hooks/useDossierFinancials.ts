"use client";

import { useFinancialTaxRates } from '@/lib/stores/financial-tax-store';
import { useMemo } from "react";
import { EstimateItem } from "@/types/estimate";
import {
  valuateEstimate,
  buildCostSummaryRows,
  type CostSummaryRow,
  type ValuationLineInput,
} from "@/lib/estimate-valuation";

export type { CostSummaryRow };

/**
 * Tổng hợp doanh thu và chi phí theo hệ số của hệ thống.
 * Chi phí nhóm có VAT dùng tỷ lệ cấu hình của tổ chức.
 */
export function calculateCostSummaryRows(
  costLines: ValuationLineInput[] = [],
  totalRevenueGross: number = 0,
): CostSummaryRow[] {
  return buildCostSummaryRows(costLines, totalRevenueGross);
}

export interface DossierFinancialSummary {
  revenueGross: number;
  revenue: number;
  cost: number;
  profit: number;
  margin: string;
  costSummaryRows: CostSummaryRow[];
}

/**
 * TICKET-51.2 & TICKET-55.1: Hook tính toán tài chính hồ sơ tour memoized
 * Đóng gói toàn bộ logic tính doanh thu, chi phí, lợi nhuận gộp, margin và các hàng tổng hợp chi phí (costSummaryRows)
 * theo tỷ lệ VAT tổng hợp của tổ chức.
 */
export function useDossierFinancials(
  estimate?: EstimateItem | null,
): DossierFinancialSummary {
  const rates = useFinancialTaxRates();
  return useMemo(() => {
    const revenueLines = estimate?.revenueLines || [];
    const costLines = estimate?.costLines || [];
    const valuation = valuateEstimate(revenueLines, costLines, rates);
    const costSummaryRows = buildCostSummaryRows(
      costLines,
      valuation.revenueGross,
      rates,
    );

    return {
      revenueGross: valuation.revenueGross,
      revenue: valuation.revenueNet,
      cost: valuation.costNet,
      profit: valuation.profitExact,
      margin:
        valuation.revenueNet > 0
          ? valuation.marginPercent.toFixed(2)
          : "0.00",
      costSummaryRows,
    };
  }, [estimate?.revenueLines, estimate?.costLines, rates]);
}

export default useDossierFinancials;
