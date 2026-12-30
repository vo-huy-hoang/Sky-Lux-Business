import type { EditableCostRow } from '../validation/estimate-validator';

// This only prepares the edit draft. The original estimate is unchanged until saved.
export function applyConfiguredCostVat(row: EditableCostRow, percent: number): EditableCostRow {
  if (row.vatRate <= 0 || row.vatRate === percent) return row;
  return { ...row, vatRate: percent };
}
