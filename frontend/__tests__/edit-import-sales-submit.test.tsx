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

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useParams: () => ({ id: 'dossier-sales-1' }),
  useRouter: () => ({ push: mockPush }),
}));

const mockUpdateEstimate = jest.fn();
const mockGetDossier = jest.fn();
const mockGetDossierEstimates = jest.fn();
const mockGetEstimate = jest.fn();
const mockSubmit = jest.fn();
const mockResubmit = jest.fn();

jest.mock('@/services/dossiers.service', () => ({
  dossiersService: {
    getDossier: (...args: any[]) => mockGetDossier(...args),
  },
}));

jest.mock('@/services/estimates.service', () => ({
  estimatesService: {
    getDossierEstimates: (...args: any[]) => mockGetDossierEstimates(...args),
    getEstimate: (...args: any[]) => mockGetEstimate(...args),
    updateEstimate: (...args: any[]) => mockUpdateEstimate(...args),
  },
}));

jest.mock('@/services/suppliers.service', () => ({
  suppliersService: {
    getSuppliers: jest.fn().mockResolvedValue({ data: [] }),
  },
}));

jest.mock('@/services/documents.service', () => ({
  documentsService: {
    getDossierDocuments: jest.fn().mockResolvedValue({ data: [] }),
  },
}));

jest.mock('@/services/workflow.service', () => ({
  workflowService: {
    submit: (...args: any[]) => mockSubmit(...args),
    resubmit: (...args: any[]) => mockResubmit(...args),
  },
}));

import { EstimateBottomActionBar } from '@/components/dossiers/edit-import/components/EstimateBottomActionBar';
import EditImportDossierPage from '@/app/(main)/dossiers/[id]/edit-import/page';
import { useAuthStore } from '@/lib/stores/auth-store';
import { EstimateStatus } from '@/types/estimate';
import { queryKeys } from '@/lib/query-keys';
import type { UserProfile } from '@/types/auth';

const salesUser: UserProfile = {
  id: 'sales-1',
  email: 'sales@skylux.vn',
  fullName: 'Sales User',
  employeeCode: 'NV-SALES-01',
  organizationId: 'org-1',
  roles: ['SALES'],
  permissions: ['dossier.view.own', 'dossier.manage'],
};

const operatorUser: UserProfile = {
  id: 'op-1',
  email: 'op@skylux.vn',
  fullName: 'Operator User',
  employeeCode: 'NV-OP-01',
  organizationId: 'org-1',
  roles: ['OPERATOR'],
  permissions: ['dossier.view.all', 'dossier.approve'],
};

describe('Ticket 02: Estimate Editor Sales "Lưu & Gửi duyệt" flow', () => {
  const activeClients: QueryClient[] = [];

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.getState().setUser(salesUser);
  });

  afterEach(() => {
    activeClients.forEach((client) => client.clear());
    activeClients.length = 0;
  });

  const makeQueryClient = () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
        mutations: { retry: false, gcTime: 0 },
      },
    });
    activeClients.push(client);
    return client;
  };

  describe('EstimateBottomActionBar', () => {
    it('shows "Lưu & Gửi duyệt" alongside "Lưu nháp" and "Lưu thay đổi" when Sales edits DRAFT or NEED_CHANGES', () => {
      const onSaveDraft = jest.fn();
      const onSaveAndSubmit = jest.fn();
      const onSaveAndWorkflowSubmit = jest.fn();

      const { rerender } = render(
        <EstimateBottomActionBar
          dossierStatus="DRAFT"
          canOperate={false}
          isSales={true}
          lastSavedTime="02/12/2026 10:00"
          isSaving={false}
          sidebarCollapsed={false}
          onCancel={jest.fn()}
          onSaveDraft={onSaveDraft}
          onSaveAndSubmit={onSaveAndSubmit}
          onSaveAndWorkflowSubmit={onSaveAndWorkflowSubmit}
        />,
      );

      expect(screen.getByRole('button', { name: /Lưu nháp/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Lưu thay đổi/i })).toBeInTheDocument();
      const salesSubmitBtn = screen.getByRole('button', { name: /Lưu & Gửi duyệt/i });
      expect(salesSubmitBtn).toBeInTheDocument();

      fireEvent.click(salesSubmitBtn);
      expect(onSaveAndWorkflowSubmit).toHaveBeenCalledTimes(1);

      rerender(
        <EstimateBottomActionBar
          dossierStatus="NEED_CHANGES"
          canOperate={false}
          isSales={true}
          lastSavedTime="02/12/2026 10:00"
          isSaving={false}
          sidebarCollapsed={false}
          onCancel={jest.fn()}
          onSaveDraft={onSaveDraft}
          onSaveAndSubmit={onSaveAndSubmit}
          onSaveAndWorkflowSubmit={onSaveAndWorkflowSubmit}
        />,
      );

      expect(screen.getByRole('button', { name: /Lưu & Gửi duyệt/i })).toBeInTheDocument();
    });

    it('preserves "Gửi lại duyệt" for APPROVED/EDITING and hides "Lưu & Gửi duyệt" for Operators', () => {
      const { rerender } = render(
        <EstimateBottomActionBar
          dossierStatus="APPROVED"
          canOperate={false}
          isSales={true}
          lastSavedTime="02/12/2026 10:00"
          isSaving={false}
          sidebarCollapsed={false}
          onCancel={jest.fn()}
          onSaveDraft={jest.fn()}
          onSaveAndSubmit={jest.fn()}
          onSaveAndWorkflowSubmit={jest.fn()}
        />,
      );

      expect(screen.getByRole('button', { name: /Gửi lại duyệt/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Lưu & Gửi duyệt/i })).not.toBeInTheDocument();

      rerender(
        <EstimateBottomActionBar
          dossierStatus="DRAFT"
          canOperate={true}
          isSales={false}
          lastSavedTime="02/12/2026 10:00"
          isSaving={false}
          sidebarCollapsed={false}
          onCancel={jest.fn()}
          onSaveDraft={jest.fn()}
          onSaveAndSubmit={jest.fn()}
          onSaveAndWorkflowSubmit={jest.fn()}
        />,
      );

      expect(screen.getByRole('button', { name: /Lưu tạm/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Lưu thay đổi/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Lưu & Gửi duyệt/i })).not.toBeInTheDocument();
    });
  });

  describe('EditImportDossierPage integration', () => {
    const setupEditorMocks = (status: string) => {
      mockGetDossier.mockResolvedValue({
        id: 'dossier-sales-1',
        code: 'DOS-SALES-001',
        name: 'Tour Singapore 4N3D',
        status,
        updatedAt: '2026-12-02T09:00:00.000Z',
        customer: { displayName: 'Agency ABC' },
      });
      mockGetDossierEstimates.mockResolvedValue({
        data: [
          {
            id: 'est-1',
            dossierId: 'dossier-sales-1',
            versionNo: 1,
            status: status === 'NEED_CHANGES' ? EstimateStatus.NEED_CHANGES : EstimateStatus.DRAFT,
          },
        ],
      });
      mockGetEstimate.mockResolvedValue({
        id: 'est-1',
        dossierId: 'dossier-sales-1',
        versionNo: 1,
        status: status === 'NEED_CHANGES' ? EstimateStatus.NEED_CHANGES : EstimateStatus.DRAFT,
        updatedAt: '2026-12-02T09:00:00.000Z',
        revenueLines: [
          {
            id: 'rev-1',
            description: 'Gói tour người lớn',
            quantity: 2,
            multiplier: 1,
            unitPrice: 10000000,
            vatRate: 0,
          },
        ],
        costLines: [
          {
            id: 'cost-1',
            description: 'Vé máy bay',
            quantity: 2,
            multiplier: 1,
            unitPrice: 4000000,
            vatRate: 0,
            categoryTitle: 'Vé máy bay',
          },
        ],
      });
      mockUpdateEstimate.mockResolvedValue({
        id: 'est-1',
        dossierId: 'dossier-sales-1',
        status: status === 'NEED_CHANGES' ? EstimateStatus.NEED_CHANGES : EstimateStatus.DRAFT,
      });
    };

    it('saves estimate and calls workflowService.submit when Sales clicks "Lưu & Gửi duyệt" on DRAFT dossier', async () => {
      setupEditorMocks('DRAFT');
      mockSubmit.mockResolvedValue({ data: { id: 'dossier-sales-1', status: 'SUBMITTED' } });

      const qc = makeQueryClient();
      const invalidateSpy = jest.spyOn(qc, 'invalidateQueries');

      render(
        <QueryClientProvider client={qc}>
          <AntdApp>
            <EditImportDossierPage />
          </AntdApp>
        </QueryClientProvider>,
      );

      const submitBtn = await screen.findByRole('button', {
        name: /Lưu & Gửi duyệt/i,
      });

      await act(async () => {
        fireEvent.click(submitBtn);
      });

      await waitFor(() => {
        expect(mockUpdateEstimate).toHaveBeenCalledTimes(1);
        expect(mockSubmit).toHaveBeenCalledWith('dossier-sales-1');
        expect(mockResubmit).not.toHaveBeenCalled();
        expect(invalidateSpy).toHaveBeenCalledWith({
          queryKey: queryKeys.dossiers.all,
        });
        expect(invalidateSpy).toHaveBeenCalledWith({
          queryKey: queryKeys.estimates.all,
        });
        expect(invalidateSpy).toHaveBeenCalledWith({
          queryKey: queryKeys.approvals.all,
        });
        expect(invalidateSpy).toHaveBeenCalledWith({
          queryKey: queryKeys.dashboards.all,
        });
        expect(mockPush).toHaveBeenCalledWith('/dossiers/dossier-sales-1');
      });
    });

    it('saves estimate and calls workflowService.resubmit when Sales clicks "Lưu & Gửi duyệt" on NEED_CHANGES dossier', async () => {
      setupEditorMocks('NEED_CHANGES');
      mockResubmit.mockResolvedValue({ data: { id: 'dossier-sales-1', status: 'RESUBMITTED' } });

      const qc = makeQueryClient();

      render(
        <QueryClientProvider client={qc}>
          <AntdApp>
            <EditImportDossierPage />
          </AntdApp>
        </QueryClientProvider>,
      );

      const submitBtn = await screen.findByRole('button', {
        name: /Lưu & Gửi duyệt/i,
      });

      await act(async () => {
        fireEvent.click(submitBtn);
      });

      await waitFor(() => {
        expect(mockUpdateEstimate).toHaveBeenCalledTimes(1);
        expect(mockResubmit).toHaveBeenCalledWith('dossier-sales-1');
        expect(mockSubmit).not.toHaveBeenCalled();
        expect(mockPush).toHaveBeenCalledWith('/dossiers/dossier-sales-1');
      });
    });

    it('does not show "Lưu & Gửi duyệt" on EditImportDossierPage when logged in as Operator', async () => {
      useAuthStore.getState().setUser(operatorUser);
      setupEditorMocks('DRAFT');

      const qc = makeQueryClient();

      render(
        <QueryClientProvider client={qc}>
          <AntdApp>
            <EditImportDossierPage />
          </AntdApp>
        </QueryClientProvider>,
      );

      await screen.findByRole('button', { name: /Lưu thay đổi/i });
      expect(
        screen.queryByRole('button', { name: /Lưu & Gửi duyệt/i }),
      ).not.toBeInTheDocument();
    });

    it('preserves "Lưu thay đổi" without workflow submit and "Gửi lại duyệt" for APPROVED dossiers', async () => {
      setupEditorMocks('DRAFT');

      const qc = makeQueryClient();
      render(
        <QueryClientProvider client={qc}>
          <AntdApp>
            <EditImportDossierPage />
          </AntdApp>
        </QueryClientProvider>,
      );

      const saveChangesBtn = await screen.findByRole('button', {
        name: /Lưu thay đổi/i,
      });
      await act(async () => {
        fireEvent.click(saveChangesBtn);
      });

      await waitFor(() => {
        expect(mockUpdateEstimate).toHaveBeenCalledTimes(1);
        expect(mockSubmit).not.toHaveBeenCalled();
        expect(mockResubmit).not.toHaveBeenCalled();
        expect(mockPush).toHaveBeenCalledWith('/dossiers/dossier-sales-1');
      });

      jest.clearAllMocks();
      setupEditorMocks('APPROVED');
      const qcApproved = makeQueryClient();
      render(
        <QueryClientProvider client={qcApproved}>
          <AntdApp>
            <EditImportDossierPage />
          </AntdApp>
        </QueryClientProvider>,
      );

      const resubmitApprovedBtn = await screen.findByRole('button', {
        name: /Gửi lại duyệt/i,
      });
      await act(async () => {
        fireEvent.click(resubmitApprovedBtn);
      });

      await waitFor(() => {
        expect(mockUpdateEstimate).toHaveBeenCalledWith(
          'est-1',
          expect.objectContaining({ status: EstimateStatus.SUBMITTED }),
        );
        expect(mockSubmit).not.toHaveBeenCalled();
        expect(mockResubmit).not.toHaveBeenCalled();
        expect(mockPush).toHaveBeenCalledWith('/dossiers/dossier-sales-1');
      });
    });
  });
});
