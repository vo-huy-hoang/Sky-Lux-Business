import React from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FinancialTaxSettingsSync } from '@/components/settings/FinancialTaxSettingsSync';

const mockGetRates = jest.fn();
jest.mock('@/services/organizations.service', () => ({
  organizationsService: { getFinancialTaxSettings: (...args: unknown[]) => mockGetRates(...args) },
}));
jest.mock('@/lib/stores/auth-store', () => ({
  useAuthStore: (selector: (state: any) => unknown) => selector({ user: { organizationId: 'org-sync' } }),
}));

function renderBoundary() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <FinancialTaxSettingsSync required><div>Financial content</div></FinancialTaxSettingsSync>
    </QueryClientProvider>,
  );
}

it('waits for the organization rates before displaying financial content', async () => {
  mockGetRates.mockResolvedValue({ revenueVatPercent: 12, costVatPercent: 15 });
  renderBoundary();
  expect(screen.queryByText('Financial content')).not.toBeInTheDocument();
  expect(await screen.findByText('Financial content')).toBeInTheDocument();
});

it('does not display financial content when loading rates fails', async () => {
  mockGetRates.mockRejectedValue(new Error('offline'));
  renderBoundary();
  expect(await screen.findByText('Không tải được tham số tài chính')).toBeInTheDocument();
  expect(screen.queryByText('Financial content')).not.toBeInTheDocument();
});
