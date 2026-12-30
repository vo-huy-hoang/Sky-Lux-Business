import React from 'react';
import { App } from 'antd';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FinancialTaxSettingsCard } from '@/components/settings/FinancialTaxSettingsCard';

const mockSave = jest.fn().mockResolvedValue({});
jest.mock('@/hooks/organizations', () => ({
  useUpdateOrganizationSetting: () => ({ mutateAsync: mockSave, isPending: false }),
}));
jest.mock('@/lib/stores/auth-store', () => ({
  useAuthStore: (selector: (state: any) => unknown) => selector({ isExecutiveAdmin: () => true }),
}));

it('saves both financial rates together', async () => {
  render(<App><FinancialTaxSettingsCard value={{ revenueVatPercent: 8, costVatPercent: 10 }} loading={false} error={false} /></App>);
  const revenue = screen.getByRole('spinbutton', { name: 'VAT tổng hợp doanh thu' });
  const cost = screen.getByRole('spinbutton', { name: 'VAT tổng hợp chi phí có VAT' });
  fireEvent.change(revenue, { target: { value: '12' } });
  fireEvent.blur(revenue);
  fireEvent.change(cost, { target: { value: '15' } });
  fireEvent.blur(cost);
  fireEvent.click(screen.getByRole('button', { name: 'Lưu tham số' }));
  await waitFor(() => expect(mockSave).toHaveBeenCalledWith({
    key: 'finance.vat', value: { revenueVatPercent: 12, costVatPercent: 15 },
  }));
});
