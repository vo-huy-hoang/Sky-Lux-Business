import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ImportCostPreviewTable } from '@/app/(main)/imports/components/preview/ImportCostPreviewTable';

jest.mock('@/lib/stores/financial-tax-store', () => ({
  useFinancialTaxRates: () => ({ costVatPercent: 12, revenueVatPercent: 8 }),
}));

it('applies the configured cost VAT from the quick action', () => {
  const onBulkApplyVat = jest.fn();
  render(<ImportCostPreviewTable
    costGroups={{}} totalCost={0} errorCount={0} vatOverrides={{}}
    hasPendingVatChanges={false} isSavingChanges={false}
    onBulkApplyVat={onBulkApplyVat} onSaveVatChanges={jest.fn()}
    onVatChange={jest.fn()} onSaveDescription={jest.fn()} onDeleteCostLine={jest.fn()}
  />);
  fireEvent.click(screen.getByRole('button', { name: 'Áp dụng VAT 12% theo cấu hình' }));
  expect(onBulkApplyVat).toHaveBeenCalledWith(12);
});
