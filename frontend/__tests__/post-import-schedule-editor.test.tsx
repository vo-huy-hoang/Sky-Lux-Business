import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { App as AntdApp } from 'antd';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('@rc-component/util/lib/getScrollBarSize', () => ({
  __esModule: true,
  default: () => 0,
  getTargetScrollBarSize: () => ({ width: 0, height: 0 }),
}));

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: jest.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  })),
});

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
window.ResizeObserver = MockResizeObserver as any;
global.ResizeObserver = MockResizeObserver as any;

const mockUpdateDossier = jest.fn();

jest.mock('@/services/dossiers.service', () => ({
  dossiersService: {
    getDossiers: jest.fn(),
    getDossier: jest.fn(),
    updateDossier: (...args: any[]) => mockUpdateDossier(...args),
  },
}));

jest.mock('@/hooks/use-payments', () => ({
  useDossierFinanceSummary: () => ({
    data: { data: { totalPaid: 0, totalReceivable: 1000000, remainingDebt: 1000000 } },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
}));

jest.mock('@/services/documents.service', () => ({
  documentsService: {
    getDossierDocuments: jest.fn().mockResolvedValue({ data: [] }),
  },
}));

import { DossierSummaryCards } from '@/components/dossiers/detail/components/DossierSummaryCards';
import { EstimateFileMetadataCard } from '@/components/dossiers/edit-import/components/EstimateFileMetadataCard';
import { useAuthStore } from '@/lib/stores/auth-store';
import type { UserProfile } from '@/types/auth';
import { queryKeys } from '@/lib/query-keys';

const ceoUser: UserProfile = {
  id: 'ceo-1',
  email: 'ceo@skylux.vn',
  fullName: 'CEO Admin',
  employeeCode: 'NV001',
  organizationId: 'org-1',
  roles: ['CEO_ADMIN'],
  permissions: ['*'],
};

const viewerUser: UserProfile = {
  id: 'viewer-1',
  email: 'viewer@skylux.vn',
  fullName: 'Viewer',
  employeeCode: 'NV002',
  organizationId: 'org-1',
  roles: ['SALES'],
  permissions: ['dossier.view.own'],
};

describe('Ticket 04: Post-import Dossier Schedule Date Editor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.getState().setUser(ceoUser);
  });

  const makeQueryClient = () =>
    new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

  it('allows setting schedule dates on an unscheduled COMPLETED dossier in DossierSummaryCards and invalidates dossier/dashboard queries', async () => {
    mockUpdateDossier.mockResolvedValue({
      id: 'dossier-completed-1',
      startDate: '2026-12-02',
      endDate: '2026-12-15',
      revenueRecognitionDate: '2026-12-15',
      version: 4,
    });

    const qc = makeQueryClient();
    const invalidateSpy = jest.spyOn(qc, 'invalidateQueries');

    render(
      <QueryClientProvider client={qc}>
        <AntdApp>
          <DossierSummaryCards
            dossier={{
              id: 'dossier-completed-1',
              code: '712525-TOUR',
              name: 'Tour Đà Nẵng',
              status: 'COMPLETED',
              startDate: null,
              endDate: null,
              version: 3,
              salesUserId: 'sales-1',
            }}
            estimate={{ currency: 'VND' }}
            currentEstimate={null}
            revenue={1000000}
            cost={600000}
            profit={400000}
            margin="40"
            meta={{ label: 'Hoàn thành', className: '', step: 3 }}
          />
        </AntdApp>
      </QueryClientProvider>,
    );

    const addBtn = screen.getByRole('button', { name: /Thêm lịch trình/i });
    fireEvent.click(addBtn);

    const startInput = screen.getByPlaceholderText('Ngày bắt đầu') as HTMLInputElement;
    const endInput = screen.getByPlaceholderText('Ngày kết thúc') as HTMLInputElement;

    fireEvent.mouseDown(startInput);
    fireEvent.change(startInput, { target: { value: '02/12/2026' } });
    fireEvent.keyDown(startInput, { key: 'Enter', code: 'Enter' });

    fireEvent.mouseDown(endInput);
    fireEvent.change(endInput, { target: { value: '15/12/2026' } });
    fireEvent.keyDown(endInput, { key: 'Enter', code: 'Enter' });

    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      expect(mockUpdateDossier).toHaveBeenCalledWith('dossier-completed-1', {
        startDate: '2026-12-02',
        endDate: '2026-12-15',
        version: 3,
      });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.dossiers.detail('dossier-completed-1'),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.dossiers.all,
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.dashboards.all,
    });
  });

  it('renders inline schedule metadata and compact editor in EstimateFileMetadataCard', async () => {
    mockUpdateDossier.mockResolvedValue({
      id: 'dossier-edit-1',
      startDate: '2026-12-05',
      endDate: '2026-12-10',
      version: 2,
    });

    const qc = makeQueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AntdApp>
          <EstimateFileMetadataCard
            dossier={{
              id: 'dossier-edit-1',
              code: '712525-EDIT',
              status: 'DRAFT',
              startDate: '2026-12-01',
              endDate: '2026-12-03',
              version: 1,
            }}
            totalRowCount={5}
            validRowCount={5}
            errorRowCount={0}
          />
        </AntdApp>
      </QueryClientProvider>,
    );

    expect(screen.getByText('01/12/2026 → 03/12/2026')).toBeInTheDocument();
    const editBtn = screen.getByRole('button', { name: /Sửa lịch trình/i });
    fireEvent.click(editBtn);

    const startInput = screen.getByPlaceholderText('Ngày bắt đầu') as HTMLInputElement;
    const endInput = screen.getByPlaceholderText('Ngày kết thúc') as HTMLInputElement;
    expect(startInput.value).toBe('01/12/2026');
    expect(endInput.value).toBe('03/12/2026');

    fireEvent.mouseDown(startInput);
    fireEvent.change(startInput, { target: { value: '05/12/2026' } });
    fireEvent.keyDown(startInput, { key: 'Enter', code: 'Enter' });

    fireEvent.mouseDown(endInput);
    fireEvent.change(endInput, { target: { value: '10/12/2026' } });
    fireEvent.keyDown(endInput, { key: 'Enter', code: 'Enter' });

    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));

    await waitFor(() => {
      expect(mockUpdateDossier).toHaveBeenCalledWith('dossier-edit-1', {
        startDate: '2026-12-05',
        endDate: '2026-12-10',
        version: 1,
      });
    });
  });

  it('keeps schedule dates read-only when dossier is LOCKED or user lacks update permission', () => {
    const qc = makeQueryClient();
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <AntdApp>
          <DossierSummaryCards
            dossier={{
              id: 'dossier-locked-1',
              status: 'LOCKED',
              startDate: '2026-12-02',
              endDate: '2026-12-15',
            }}
            estimate={{ currency: 'VND' }}
            currentEstimate={null}
            revenue={0}
            cost={0}
            profit={0}
            margin="0"
            meta={{ label: 'Đã khóa', className: '', step: 4 }}
          />
        </AntdApp>
      </QueryClientProvider>,
    );

    expect(screen.getByTestId('schedule-locked-readonly')).toHaveTextContent(
      'Đã khóa lịch trình',
    );
    expect(screen.queryByRole('button', { name: /Sửa lịch trình|Thêm lịch trình/i })).toBeNull();

    // Non-owner read-only user on unlocked dossier cannot edit either
    act(() => {
      useAuthStore.getState().setUser(viewerUser);
    });
    rerender(
      <QueryClientProvider client={qc}>
        <AntdApp>
          <DossierSummaryCards
            dossier={{
              id: 'dossier-unlocked-other',
              status: 'COMPLETED',
              startDate: null,
              endDate: null,
              salesUserId: 'someone-else',
            }}
            estimate={{ currency: 'VND' }}
            currentEstimate={null}
            revenue={0}
            cost={0}
            profit={0}
            margin="0"
            meta={{ label: 'Hoàn thành', className: '', step: 3 }}
          />
        </AntdApp>
      </QueryClientProvider>,
    );

    expect(screen.queryByRole('button', { name: /Sửa lịch trình|Thêm lịch trình/i })).toBeNull();

    // Non-CEO OPERATOR (even with dossier.manage.all) cannot edit schedule on APPROVED dossier
    act(() => {
      useAuthStore.getState().setUser({
        id: 'op-1',
        email: 'op@skylux.vn',
        fullName: 'Operator',
        employeeCode: 'NV003',
        organizationId: 'org-1',
        roles: ['OPERATOR'],
        permissions: ['dossier.manage.all', 'dossier.update'],
      });
    });
    rerender(
      <QueryClientProvider client={qc}>
        <AntdApp>
          <DossierSummaryCards
            dossier={{
              id: 'dossier-approved-1',
              status: 'APPROVED',
              startDate: '2026-12-02',
              endDate: '2026-12-15',
              salesUserId: 'sales-1',
              operatorUserId: 'op-1',
            }}
            estimate={{ currency: 'VND' }}
            currentEstimate={null}
            revenue={0}
            cost={0}
            profit={0}
            margin="0"
            meta={{ label: 'Đã duyệt', className: '', step: 2 }}
          />
        </AntdApp>
      </QueryClientProvider>,
    );

    expect(screen.queryByRole('button', { name: /Sửa lịch trình|Thêm lịch trình/i })).toBeNull();
  });
});
