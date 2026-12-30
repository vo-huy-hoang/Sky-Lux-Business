import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { FinancialReportingHubNav } from '@/components/reports/FinancialReportingHubNav';
import {
  FinancialReportingHubProvider,
  FinancialReportingShell,
  isFinancialReportingHubPath,
} from '@/components/reports/FinancialReportingShell';

const mockPush = jest.fn();
let currentPathname = '/reports';

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
  usePathname: () => currentPathname,
}));

describe('FinancialReportingHubNav Component', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    currentPathname = '/reports';
  });

  it('renders only Báo cáo quản trị and Doanh thu & Chi phí tabs (KPI Sales is now a standalone sidebar tab)', () => {
    render(<FinancialReportingHubNav />);

    expect(screen.getByTestId('financial-reporting-hub-nav')).toBeInTheDocument();
    expect(screen.getByTestId('tab-reports')).toHaveTextContent('Báo cáo quản trị');
    expect(screen.getByTestId('tab-revenue')).toHaveTextContent('Doanh thu & Chi phí');
    expect(screen.queryByTestId('tab-kpi')).toBeNull();
  });

  it('highlights the reports tab when on /reports', () => {
    currentPathname = '/reports';
    render(<FinancialReportingHubNav />);

    const reportsTab = screen.getByTestId('tab-reports');
    expect(reportsTab).toHaveAttribute('aria-current', 'page');
    expect(reportsTab.className).toContain('bg-[var(--color-primary-950)]');

    const revenueTab = screen.getByTestId('tab-revenue');
    expect(revenueTab).not.toHaveAttribute('aria-current');
  });

  it('highlights the revenue tab when on /revenue', () => {
    currentPathname = '/revenue';
    render(<FinancialReportingHubNav />);

    const revenueTab = screen.getByTestId('tab-revenue');
    expect(revenueTab).toHaveAttribute('aria-current', 'page');
    expect(revenueTab.className).toContain('bg-[var(--color-primary-950)]');

    const reportsTab = screen.getByTestId('tab-reports');
    expect(reportsTab).not.toHaveAttribute('aria-current');
  });

  it('calls router.push when clicking a different tab', () => {
    currentPathname = '/reports';
    render(<FinancialReportingHubNav />);

    fireEvent.click(screen.getByTestId('tab-revenue'));
    expect(mockPush).toHaveBeenCalledWith('/revenue');
  });

  it('does not call router.push when clicking the currently active tab', () => {
    currentPathname = '/reports';
    render(<FinancialReportingHubNav />);

    fireEvent.click(screen.getByTestId('tab-reports'));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('matches financial reporting hub paths consistently and excludes /kpi', () => {
    expect(isFinancialReportingHubPath('/reports')).toBe(true);
    expect(isFinancialReportingHubPath('/revenue')).toBe(true);
    expect(isFinancialReportingHubPath('/kpi')).toBe(false);
    expect(isFinancialReportingHubPath('/kpi/detail')).toBe(false);
    expect(isFinancialReportingHubPath('/dossiers')).toBe(false);
    expect(isFinancialReportingHubPath(null)).toBe(false);
  });

  it('renders FinancialReportingHubNav once via MainLayout provider without duplicating inside FinancialReportingShell', () => {
    render(
      <FinancialReportingHubProvider>
        <FinancialReportingHubNav />
        <FinancialReportingShell>
          <div>Nội dung tab</div>
        </FinancialReportingShell>
      </FinancialReportingHubProvider>,
    );

    expect(screen.getAllByTestId('financial-reporting-hub-nav')).toHaveLength(1);
    expect(screen.getByText('Nội dung tab')).toBeInTheDocument();
  });

  it('renders FinancialReportingHubNav automatically in standalone FinancialReportingShell when showNav is true', () => {
    render(
      <FinancialReportingShell showNav>
        <div>Nội dung standalone</div>
      </FinancialReportingShell>,
    );

    expect(screen.getAllByTestId('financial-reporting-hub-nav')).toHaveLength(1);
    expect(screen.getByText('Nội dung standalone')).toBeInTheDocument();
  });
});
