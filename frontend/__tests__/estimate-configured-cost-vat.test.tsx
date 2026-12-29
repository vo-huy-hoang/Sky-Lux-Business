import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { EstimateCostEditorTable } from '@/components/dossiers/edit-import/components/EstimateCostEditorTable';
import { applyConfiguredCostVat } from '@/components/dossiers/edit-import/utils/configured-cost-vat';
import type { EditableCostRow } from '@/components/dossiers/edit-import/validation/estimate-validator';

jest.mock('@/lib/stores/financial-tax-store', () => ({
  useFinancialTaxRates: () => ({ costVatPercent: 10, revenueVatPercent: 8 }),
}));

it('prepares taxable rows with the configured rate without changing the saved row', () => {
  const saved = { id: 'taxed', vatRate: 8, sourceAmount: 123 } as EditableCostRow;
  const noVat = { ...saved, id: 'no-vat', vatRate: 0 };
  expect(applyConfiguredCostVat(saved, 10)).toEqual({ ...saved, vatRate: 10 });
  expect(saved.vatRate).toBe(8);
  expect(applyConfiguredCostVat(noVat, 10)).toBe(noVat);
});

it('lets the user retain the saved rates in the draft', () => {
  const onChange = jest.fn();
  render(<EstimateCostEditorTable
    costRows={[]} costVatSections={[]} costNoVatItems={[]}
    totalCostVat={0} totalCostNoVatSum={0} grandTotalCost={0}
    configuredCostVatCount={2} useConfiguredCostVat onUseConfiguredCostVatChange={onChange}
    supplierOptions={[]} onCellChange={jest.fn()} onAddRow={jest.fn()} onDeleteRow={jest.fn()}
  />);
  const checkbox = screen.getByRole('checkbox', { name: /Dùng VAT 10%/ });
  expect(checkbox).toBeChecked();
  fireEvent.click(checkbox);
  expect(onChange).toHaveBeenCalledWith(false);
});
