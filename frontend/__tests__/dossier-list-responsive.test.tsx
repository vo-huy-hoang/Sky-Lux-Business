import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { DossierActiveTable } from '@/components/dossiers/list/DossierActiveTable';
import { DossierArchivedTable } from '@/components/dossiers/list/DossierArchivedTable';
import { DossierFilterToolbar } from '@/components/dossiers/list/DossierFilterToolbar';
import { DossierListKpiBar } from '@/components/dossiers/list/DossierListKpiBar';
import {
  DossierStatus,
  getDossierStatusMeta,
} from '@/lib/dossier-status-metadata';

interface CapturedTableProps {
  columns: Array<{
    key?: string;
    width?: number | string;
    fixed?: string | boolean;
  }>;
  scroll?: { x?: number | string };
  tableLayout?: string;
  pagination?: { responsive?: boolean };
  className?: string;
}

const capturedTables: CapturedTableProps[] = [];

const mockUseBreakpoint = jest.fn(() => ({ md: true, lg: true, xl: true }));

jest.mock('antd', () => {
  const actual = jest.requireActual('antd');
  return {
    ...actual,
    Grid: {
      ...actual.Grid,
      useBreakpoint: () => mockUseBreakpoint(),
    },
    Table: (props: CapturedTableProps) => {
      capturedTables.push(props);
      return <div data-testid="mock-dossier-table" />;
    },
  };
});

describe('Dossier directory responsive layout & table safeguards', () => {
  beforeEach(() => {
    capturedTables.length = 0;
    mockUseBreakpoint.mockReturnValue({ md: true, lg: true, xl: true });
  });

  it('DossierActiveTable configures horizontal scroll, pixel widths, pinned right actions, and responsive pagination for CEO/Operator and Sales', () => {
    render(
      <DossierActiveTable
        dossiers={[]}
        total={0}
        page={1}
        pageSize={10}
        isLoading={false}
        isOperator={false}
        isSales={false}
        deletingId={null}
        currentUser={{ id: 'ceo-1', roles: ['CEO_ADMIN'] }}
        hasRole={(role) => role === 'CEO_ADMIN'}
        onPageChange={jest.fn()}
        onDelete={jest.fn()}
        onOpenDangerModal={jest.fn()}
      />,
    );

    const ceoTable = capturedTables[capturedTables.length - 1];
    expect(ceoTable.tableLayout).toBeUndefined();
    expect(typeof ceoTable.scroll?.x).toBe('number');
    expect(ceoTable.pagination?.responsive).toBe(true);

    const ceoActionsCol = ceoTable.columns.find((col) => col.key === 'actions');
    expect(ceoActionsCol?.fixed).toBe('right');
    expect(typeof ceoActionsCol?.width).toBe('number');
    // Fits two 42px AntD icon buttons + 8px gap + 20px horizontal cell padding
    expect(ceoActionsCol?.width as number).toBeGreaterThanOrEqual(116);

    // Every visible column uses numeric pixel width and scroll.x covers the full sum
    const ceoWidthSum = ceoTable.columns.reduce((sum, col) => {
      expect(typeof col.width).toBe('number');
      return sum + (col.width as number);
    }, 0);
    expect(ceoTable.scroll?.x as number).toBeGreaterThanOrEqual(ceoWidthSum);

    render(
      <DossierActiveTable
        dossiers={[]}
        total={0}
        page={1}
        pageSize={10}
        isLoading={false}
        isOperator={true}
        isSales={false}
        deletingId={null}
        currentUser={{ id: 'op-1', roles: ['OPERATOR'] }}
        hasRole={(role) => role === 'OPERATOR'}
        onPageChange={jest.fn()}
        onDelete={jest.fn()}
        onOpenDangerModal={jest.fn()}
      />,
    );

    const opTable = capturedTables[capturedTables.length - 1];
    expect(opTable.className).toContain('op-table');
    expect(opTable.className).toContain('dossier-list-table');
    expect(opTable.columns.find((col) => col.key === 'actions')?.fixed).toBe('right');

    render(
      <DossierActiveTable
        dossiers={[]}
        total={0}
        page={1}
        pageSize={10}
        isLoading={false}
        isOperator={false}
        isSales={true}
        deletingId={null}
        currentUser={{ id: 'sales-1', roles: ['SALES'] }}
        hasRole={(role) => role === 'SALES'}
        onPageChange={jest.fn()}
        onDelete={jest.fn()}
        onOpenDangerModal={jest.fn()}
      />,
    );

    const salesTable = capturedTables[capturedTables.length - 1];
    expect(salesTable.scroll?.x as number).toBeGreaterThan(
      ceoTable.scroll?.x as number,
    );
    expect(
      salesTable.columns.find((col) => col.key === 'actions')?.fixed,
    ).toBe('right');
  });

  it('DossierArchivedTable gives every column explicit width, computes scroll.x >= total width, fits 42px buttons, and pins actions right', () => {
    render(
      <DossierArchivedTable
        dossiers={[]}
        total={0}
        page={1}
        pageSize={10}
        isLoading={false}
        isOperator={true}
        restoringId={null}
        purgingId={null}
        currentUser={{ id: 'op-1', roles: ['OPERATOR'] }}
        hasRole={(role) => role === 'OPERATOR'}
        onPageChange={jest.fn()}
        onRestore={jest.fn()}
        onOpenPurgeModal={jest.fn()}
      />,
    );

    const archivedTable = capturedTables[capturedTables.length - 1];
    expect(archivedTable.pagination?.responsive).toBe(true);
    expect(archivedTable.className).toContain('dossier-list-table');

    const widthSum = archivedTable.columns.reduce((sum, col) => {
      expect(typeof col.width).toBe('number');
      return sum + (col.width as number);
    }, 0);
    expect(archivedTable.scroll?.x as number).toBeGreaterThanOrEqual(widthSum);

    const actionsCol = archivedTable.columns.find((col) => col.key === 'actions');
    expect(actionsCol?.fixed).toBe('right');
    // Fits "Khôi phục" button + 8px gap + 42px purge icon button + 20px padding
    expect(actionsCol?.width as number).toBeGreaterThanOrEqual(204);
  });

  it('DossierFilterToolbar uses progressive responsive grid breakpoints (1 -> 2 -> 4 cols) instead of overflowing at md', () => {
    const { container } = render(
      <DossierFilterToolbar
        isOperator={false}
        search=""
        onSearchChange={jest.fn()}
        onDepartureDateChange={jest.fn()}
        onStatusChange={jest.fn()}
        onReset={jest.fn()}
        onClearSalesFilter={jest.fn()}
      />,
    );

    const grid = container.querySelector('.grid');
    expect(grid).not.toBeNull();
    expect(grid?.className).toContain('grid-cols-1');
    expect(grid?.className).toContain('sm:grid-cols-2');
    expect(grid?.className).toContain('xl:grid-cols-');
    expect(grid?.className).not.toContain('md:grid-cols-');
    // Hides reset button when no filter is active
    expect(screen.queryByRole('button', { name: /Xóa bộ lọc/i })).not.toBeInTheDocument();
  });

  it('DossierFilterToolbar shows active filter count button only when filters are applied and supports embedded mode', () => {
    const onReset = jest.fn();
    const { container } = render(
      <DossierFilterToolbar
        embedded
        isOperator={false}
        search="SATGURU"
        status="IN_REVIEW"
        activeFilterCount={2}
        onSearchChange={jest.fn()}
        onDepartureDateChange={jest.fn()}
        onStatusChange={jest.fn()}
        onReset={onReset}
        onClearSalesFilter={jest.fn()}
      />,
    );

    expect(container.querySelector('.ant-card')).toBeNull();
    const resetBtn = screen.getByRole('button', { name: /Xóa bộ lọc \(2\)/i });
    fireEvent.click(resetBtn);
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('DossierListKpiBar supports 1-click quick filtering with aria-pressed state and active badge', () => {
    const onSelectBucket = jest.fn();
    render(
      <DossierListKpiBar
        summary={{ total: 10, waiting: 1, needsChanges: 0, approved: 9 }}
        isLoading={false}
        isOperator={false}
        activeBucket="waiting"
        onSelectBucket={onSelectBucket}
      />,
    );

    const waitingBtn = screen.getByTestId('dossier-kpi-waiting');
    const totalBtn = screen.getByTestId('dossier-kpi-total');
    expect(waitingBtn).toHaveAttribute('aria-pressed', 'true');
    expect(totalBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Đang lọc')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('dossier-kpi-approved'));
    expect(onSelectBucket).toHaveBeenCalledWith('approved');
  });

  it('DossierActiveTable orders CRM columns naturally (Mã hồ sơ → Khách hàng → Tuyến → Lịch trình → Sales) and differentiates status colors', () => {
    render(
      <DossierActiveTable
        dossiers={[]}
        total={0}
        page={1}
        pageSize={10}
        isLoading={false}
        isOperator={false}
        isSales={false}
        deletingId={null}
        currentUser={{ id: 'ceo-1', roles: ['CEO_ADMIN'] }}
        hasRole={(role) => role === 'CEO_ADMIN'}
        onPageChange={jest.fn()}
        onDelete={jest.fn()}
        onOpenDangerModal={jest.fn()}
      />,
    );

    const keys = capturedTables[capturedTables.length - 1].columns.map(
      (col) => col.key,
    );
    expect(keys).toEqual([
      'code',
      'customer',
      'route',
      'startDate',
      'sales',
      'status',
      'updatedAt',
      'actions',
    ]);

    expect(getDossierStatusMeta(DossierStatus.APPROVED).className).toBe(
      'skylux-status-info',
    );
    expect(getDossierStatusMeta(DossierStatus.COMPLETED).className).toBe(
      'skylux-status-valid',
    );
    expect(getDossierStatusMeta(DossierStatus.LOCKED).className).toBe(
      'skylux-status-neutral',
    );

    // Unpins actions column on narrow mobile viewports (< md) so it doesn't obscure 1/3 of screen
    mockUseBreakpoint.mockReturnValue({ xs: true, sm: false, md: false } as any);
    render(
      <DossierActiveTable
        dossiers={[]}
        total={0}
        page={1}
        pageSize={10}
        isLoading={false}
        isOperator={false}
        isSales={false}
        deletingId={null}
        currentUser={{ id: 'ceo-1', roles: ['CEO_ADMIN'] }}
        hasRole={(role) => role === 'CEO_ADMIN'}
        onPageChange={jest.fn()}
        onDelete={jest.fn()}
        onOpenDangerModal={jest.fn()}
      />,
    );
    const mobileTable = capturedTables[capturedTables.length - 1];
    expect(
      mobileTable.columns.find((col) => col.key === 'actions')?.fixed,
    ).toBeUndefined();
  });
});
