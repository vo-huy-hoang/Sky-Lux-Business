---
status: accepted
---

# ADR-0002: Excel 8% VAT Valuation Net vs. Workbook Gross

## Decision

Sky-Lux CRM standardizes financial estimate valuation around `EXCEL_VAT_DIVISOR = 1.08` in two 1:1 pure TypeScript modules: [estimate-valuation.util.ts](file:///d:/Sky-Lux-Business/backend/src/common/utils/estimate-valuation.util.ts) (backend) and [estimate-valuation.ts](file:///d:/Sky-Lux-Business/frontend/lib/estimate-valuation.ts) (frontend):

- **Workbook Gross**: `quantity * multiplier * unitPrice` (preserving explicit `0`, and falling back to `sourceAmount` on the frontend when `unitPrice` is absent or `0`).
- **Revenue Valued Net**: `revenueGross / 1.08`.
- **Cost Valued Net**: `vatRate > 0 ? gross / 1.08 : gross` (`costVatNet + costNoVatNet`).
- **Gross Profit & Margin**: `profitExact = revenueNet - costNet`, `profit = Math.round(profitExact)`, and `marginPercent = revenueNet > 0 ? Number(((profitExact / revenueNet) * 100).toFixed(2)) : 0`.
- **Workbook Summary Reconciliation**: `reconcileEstimateValuation` classifies imported workbook deltas as `'MATCHED'` (`<= 1` VND), `'ROUNDING_TOLERANCE'` (`> 1` and `<= 1000` VND), or `'MISMATCH'` (`> 1000` VND or `hasLineTampering`).

## Considered Options

- **Per-line variable VAT divisor (`1 + vatRate / 100`) for revenue**: Rejected because Sky-Lux's tour accounting workbooks apply a uniform 8% summary VAT normalization (`1.08`) to tour revenue and VAT-eligible service costs while leaving zero-VAT costs unadjusted.
- **Backend-only calculation**: Rejected for preview/editing UX because interactive import previews and estimate editors require instant, deterministic client-side totals without round-trips.

## Consequences

- Both backend and frontend valuation cores are pure, I/O-free modules covered by parity unit tests ([estimate-valuation.util.spec.ts](file:///d:/Sky-Lux-Business/backend/src/common/utils/estimate-valuation.util.spec.ts), [estimate-valuation.test.ts](file:///d:/Sky-Lux-Business/frontend/__tests__/estimate-valuation.test.ts)).
- Any future change to VAT policy (e.g., changing `EXCEL_VAT_DIVISOR`) must be applied identically to both modules and persisted `net_amount` snapshots must remain untouched for historical approved estimates.
