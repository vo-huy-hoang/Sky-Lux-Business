import React from 'react';
import { render, screen } from '@testing-library/react';
import { TopSuppliersCard } from '@/components/dashboard/TopSuppliersCard';

describe('TopSuppliersCard shared analytics widget', () => {
  it('renders empty state when supplier list is empty', () => {
    render(<TopSuppliersCard suppliers={[]} titleAs="h2" />);

    expect(
      screen.getByRole('heading', { level: 2, name: 'Doanh thu Nhà cung cấp' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Top 0 NCC')).toBeInTheDocument();
    expect(
      screen.getByText('Chưa có dữ liệu nhà cung cấp trong kỳ'),
    ).toBeInTheDocument();
    expect(screen.getByText('Tổng nhóm đang hiển thị')).toBeInTheDocument();
    expect(screen.getByText('0 Tr')).toBeInTheDocument();
  });

  it('renders ranked suppliers, percentages, progress bars, and titleAs="span" variant', () => {
    render(
      <TopSuppliersCard
        titleAs="span"
        suppliers={[
          {
            supplierId: 'sup-1',
            supplierCode: 'NCC-01',
            supplierName: 'Vietnam Airlines',
            amount: 60_000_000,
            dossierCount: 4,
          },
          {
            supplierId: 'sup-2',
            supplierCode: 'NCC-02',
            supplierName: 'Vinpearl Resort',
            amount: 40_000_000,
            dossierCount: 2,
          },
        ]}
      />,
    );

    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(screen.getByText('Doanh thu Nhà cung cấp')).toBeInTheDocument();
    expect(screen.getByText('Top 2 NCC')).toBeInTheDocument();
    expect(screen.getByText('Vietnam Airlines')).toBeInTheDocument();
    expect(screen.getByText('NCC-01 · 4 hồ sơ')).toBeInTheDocument();
    expect(screen.getByText('60 Tr')).toBeInTheDocument();
    expect(screen.getByText('60.0%')).toBeInTheDocument();
    expect(screen.getByText('40 Tr')).toBeInTheDocument();
    expect(screen.getByText('40.0%')).toBeInTheDocument();
    expect(screen.getByText('100 Tr')).toBeInTheDocument();

    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(2);
    expect(bars[0]).toHaveAttribute(
      'aria-label',
      'Vietnam Airlines: 60 triệu đồng',
    );
    expect(bars[0]).toHaveAttribute('aria-valuenow', '100');
    expect(bars[1]).toHaveAttribute('aria-valuenow', '67');
  });
});
