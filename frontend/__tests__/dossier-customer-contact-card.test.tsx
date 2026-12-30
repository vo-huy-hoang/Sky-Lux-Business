import '@testing-library/jest-dom';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { App as AntdApp } from 'antd';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('@/hooks/use-payments', () => ({
  useDossierFinanceSummary: () => ({
    data: {
      data: { totalPaid: 0, totalReceivable: 10000000, remainingDebt: 10000000 },
    },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
}));

import { DossierSummaryCards } from '@/components/dossiers/detail/components/DossierSummaryCards';
import { DossierItem } from '@/types/dossier';

describe('Ticket 03: Dossier Detail Customer Contact Card', () => {
  const renderSummaryCards = (dossier: DossierItem) => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={queryClient}>
        <AntdApp>
          <DossierSummaryCards
            dossier={dossier}
            estimate={undefined}
            currentEstimate={undefined}
            revenue={145800000}
            cost={120000000}
            profit={25800000}
            margin="17.7"
            meta={{
              label: 'Đã duyệt',
              className: 'bg-emerald-50 text-emerald-700',
              step: 2,
            }}
          />
        </AntdApp>
      </QueryClientProvider>,
    );
  };

  const baseFields = {
    createdAt: '2026-12-16T00:00:00.000Z',
    updatedAt: '2026-12-16T00:00:00.000Z',
  };

  it('displays populated customer phone and email inside Khách hàng card with clean overflow handling', () => {
    renderSummaryCards({
      ...baseFields,
      id: 'dos-1',
      code: 'DOS-CODLUCK-01',
      name: 'TOUR CÔNG TY CODLUCK',
      customerId: 'cust-1',
      customerName: 'Võ Huy Hoàng',
      status: 'APPROVED',
      customer: {
        id: 'cust-1',
        code: 'IMP-12345678',
        displayName: 'Võ Huy Hoàng',
        phone: '0974231560',
        email: 'very.long.agency.contact.department@satgurutravel.com',
      },
    });

    const card = screen.getByTestId('dossier-customer-summary-card');
    expect(card).toHaveTextContent('Võ Huy Hoàng');
    expect(card).toHaveTextContent('IMP-12345678');
    expect(card).toHaveTextContent('0974231560');
    expect(card).toHaveTextContent(
      'very.long.agency.contact.department@satgurutravel.com',
    );
    const emailRow = card.querySelector(
      '[title="very.long.agency.contact.department@satgurutravel.com"]',
    );
    expect(emailRow).toHaveClass('truncate');
  });

  it('shows graceful fallback when phone is blank and email is populated (or both empty)', () => {
    const { unmount } = renderSummaryCards({
      ...baseFields,
      id: 'dos-2',
      code: 'DOS-SATGURU-01',
      name: 'SATGURU',
      customerId: 'cust-2',
      customerName: 'Anh Min',
      status: 'DRAFT',
      customer: {
        id: 'cust-2',
        code: 'IMP-SATGURU',
        displayName: 'Anh Min',
        phone: null,
        email: 'invoice.vn@satgurutravel.com',
      },
    });

    let card = screen.getByTestId('dossier-customer-summary-card');
    expect(card).toHaveTextContent('SĐT: Chưa có');
    expect(card).toHaveTextContent('invoice.vn@satgurutravel.com');
    unmount();

    renderSummaryCards({
      ...baseFields,
      id: 'dos-3',
      code: 'DOS-EMPTY-01',
      name: 'TOUR KHÔNG SĐT EMAIL',
      customerId: 'cust-3',
      customerName: 'Khách Lẻ',
      status: 'DRAFT',
      customer: {
        id: 'cust-3',
        code: 'IMP-EMPTY',
        displayName: 'Khách Lẻ',
      },
    });

    card = screen.getByTestId('dossier-customer-summary-card');
    expect(card).toHaveTextContent('SĐT: Chưa có');
    expect(card).toHaveTextContent('Email: Chưa có');
  });

  it('displays only assigned Sales info inside Sale phụ trách card without status tag or estimate version', () => {
    renderSummaryCards({
      ...baseFields,
      id: 'dos-4',
      code: 'DOS-SALE-01',
      name: 'SATGURU',
      customerId: 'cust-4',
      customerName: 'Anh Min',
      status: 'IN_REVIEW',
      salesUser: {
        id: 'sale-1',
        fullName: 'Nguyễn Văn Minh',
        email: 'ceo@skylux.vn',
        employeeCode: 'NV001',
      },
    } as DossierItem);

    const salesCard = screen.getByTestId('dossier-sales-summary-card');
    expect(salesCard).toHaveTextContent('Sale phụ trách');
    expect(salesCard).toHaveTextContent('Nguyễn Văn Minh');
    expect(salesCard).toHaveTextContent('Mã NV: NV001');
    expect(salesCard).toHaveTextContent('ceo@skylux.vn');
    expect(salesCard).not.toHaveTextContent('Đã duyệt');
    expect(salesCard).not.toHaveTextContent('Chưa có DT');
  });
});
