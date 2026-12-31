import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App as AntdApp } from 'antd';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DossierDetailView from '@/components/dossiers/DossierDetailView';
import { DisplayCodeEditModal } from '@/components/common/DisplayCodeEditModal';
import { EstimateCustomerContactCard } from '@/components/dossiers/edit-import/components/EstimateCustomerContactCard';
import { DossierDangerDeleteModal } from '@/components/dossiers/DossierDangerDeleteModal';
import { DossierPurgeModal } from '@/components/dossiers/DossierPurgeModal';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useDossierUIStore } from '@/components/dossiers/detail/stores/useDossierUIStore';
import { dossiersService } from '@/services/dossiers.service';
import { estimatesService } from '@/services/estimates.service';
import { workflowService } from '@/services/workflow.service';
import { paymentsService } from '@/services/payments.service';
import { EstimateStatus } from '@/types/estimate';

jest.mock('@ant-design/icons', () => ({
  TeamOutlined: () => <span data-testid="team-icon" />,
  FolderOpenOutlined: () => <span data-testid="folder-icon" />,
  ClockCircleOutlined: () => <span data-testid="clock-icon" />,
  CalendarOutlined: () => <span data-testid="calendar-icon" />,
  DollarOutlined: () => <span data-testid="dollar-icon" />,
  RiseOutlined: () => <span data-testid="rise-icon" />,
  WalletOutlined: () => <span data-testid="wallet-icon" />,
  WarningOutlined: () => <span data-testid="warning-icon" />,
  PayCircleOutlined: () => <span data-testid="pay-circle-icon" />,
  EditOutlined: () => <span data-testid="edit-icon" />,
  DownloadOutlined: () => <span data-testid="download-icon" />,
  ArrowLeftOutlined: () => <span data-testid="arrow-left-icon" />,
  CheckCircleOutlined: () => <span data-testid="check-circle-icon" />,
  LockOutlined: () => <span data-testid="lock-icon" />,
  RocketOutlined: () => <span data-testid="rocket-icon" />,
  SendOutlined: () => <span data-testid="send-icon" />,
  SyncOutlined: () => <span data-testid="sync-icon" />,
  MessageOutlined: () => <span data-testid="message-icon" />,
  UserOutlined: () => <span data-testid="user-icon" />,
  FileExcelOutlined: () => <span data-testid="excel-icon" />,
  FilePdfOutlined: () => <span data-testid="pdf-icon" />,
  BarChartOutlined: () => <span data-testid="bar-chart-icon" />,
  FileTextOutlined: () => <span data-testid="file-text-icon" />,
  DeleteOutlined: () => <span data-testid="delete-icon" />,
  ExclamationCircleOutlined: () => <span data-testid="exclamation-icon" />,
  HistoryOutlined: () => <span data-testid="history-icon" />,
  SafetyOutlined: () => <span data-testid="safety-icon" />,
  CameraOutlined: () => <span data-testid="camera-icon" />,
  PhoneOutlined: () => <span data-testid="phone-icon" />,
  MailOutlined: () => <span data-testid="mail-icon" />,
}));

jest.mock('@/components/documents/DossierDocumentsTab', () => {
  const MockDocumentsTab = () => <div data-testid="documents-tab" />;
  return MockDocumentsTab;
});
jest.mock('@/app/(main)/dossiers/components/DossierComments', () => {
  const MockCommentsTab = () => <div data-testid="comments-tab" />;
  return MockCommentsTab;
});
jest.mock('@/components/dossiers/detail/components/DossierPaymentsTab', () => {
  const MockPaymentsTab = () => <div data-testid="payments-tab" />;
  return MockPaymentsTab;
});

jest.mock('@/services/dossiers.service', () => ({
  dossiersService: {
    getDossier: jest.fn(),
    deleteDossier: jest.fn(),
    getDossierDisplayCodeHistory: jest.fn().mockResolvedValue([]),
    updateDossierDisplayCode: jest.fn(),
  },
}));

jest.mock('@/services/estimates.service', () => ({
  estimatesService: {
    getDossierEstimates: jest.fn(),
    getEstimate: jest.fn(),
  },
}));

jest.mock('@/services/workflow.service', () => ({
  workflowService: {
    getWorkflowHistory: jest.fn(),
    startReview: jest.fn(),
    approve: jest.fn(),
    requestChanges: jest.fn(),
    submit: jest.fn(),
    resubmit: jest.fn(),
    complete: jest.fn(),
    lock: jest.fn(),
  },
}));

jest.mock('@/services/payments.service', () => ({
  paymentsService: {
    getFinanceSummary: jest.fn(),
    getDossierPayments: jest.fn(),
  },
}));

beforeAll(() => {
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

  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

describe('Feedback Requirements Verification (Parts 1, 2, 3)', () => {
  const createWrapper = () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    const TestWrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <AntdApp>{children}</AntdApp>
      </QueryClientProvider>
    );
    return TestWrapper;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    useDossierUIStore.getState().resetUIState();
    useAuthStore.setState({
      user: {
        id: 'usr-sales',
        fullName: 'Đào Thị Sự',
        roles: ['SALES'],
        permissions: ['dossier.update', 'dossier.view.own'],
      } as any,
      isAuthenticated: true,
    });
  });

  it('Part 1: DisplayCodeEditModal hides system ID, validates format & mandatory reason, and renders history', async () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    const wrapper = createWrapper();

    render(
      <DisplayCodeEditModal
        open={true}
        entityType="DOSSIER"
        entityId="dos-uuid-1"
        systemCode="IMP-203696"
        currentDisplayCode="203696-MINH-HUY"
        entityStatus="APPROVED"
        canEdit={true}
        isLocked={false}
        history={[
          {
            id: 'hist-1',
            organizationId: 'org-1',
            entityType: 'DOSSIER',
            entityId: 'dos-uuid-1',
            oldDisplayCode: 'IMP-203696',
            newDisplayCode: '203696-MINH-HUY',
            reason: 'Đổi theo số hợp đồng',
            changedByUser: { id: 'usr-sales', fullName: 'Đào Thị Sự' },
            entityStatusAtChange: 'APPROVED',
            createdAt: '2026-12-16T08:00:00Z',
          },
        ]}
        onClose={jest.fn()}
        onSubmit={onSubmit}
      />,
      { wrapper },
    );

    expect(screen.queryByText('dos-uuid-1')).not.toBeInTheDocument();
    expect(screen.getByText('IMP-203696')).toBeInTheDocument();
    expect(screen.getByText(/IMP-203696 → 203696-MINH-HUY/)).toBeInTheDocument();
    expect(screen.getByText(/Đổi theo số hợp đồng/)).toBeInTheDocument();

    const codeInput = screen.getByLabelText(/Mã hiển thị hồ sơ mới/i);
    const reasonInput = screen.getByLabelText(/Lý do thay đổi/i);

    fireEvent.change(codeInput, { target: { value: '203696-minh-huy-v2' } });
    fireEvent.change(reasonInput, {
      target: { value: 'Kế toán yêu cầu bổ sung hậu tố hợp đồng' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Lưu mã hiển thị/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        displayCode: '203696-MINH-HUY-V2',
        reason: 'Kế toán yêu cầu bổ sung hậu tố hợp đồng',
      });
    });
  });

  it('Part 2: DossierDetailView keeps exactly ONE "Sửa dự toán" button, collapses workflow, and groups payment metrics', async () => {
    (dossiersService.getDossier as jest.Mock).mockResolvedValue({
      id: 'dos-1',
      code: 'IMP-203696',
      displayCode: '203696-MINH-HUY',
      name: 'Sân bay - Nội thành Đà Nẵng - Sân bay',
      route: 'Sân bay - Nội thành Đà Nẵng - Sân bay',
      startDate: '2026-12-11',
      endDate: '2026-12-13',
      tourDuration: '3 ngày 2 đêm',
      status: 'APPROVED',
      customerId: 'cust-1',
      customerName: 'Kim Chi',
      customer: {
        id: 'cust-1',
        code: 'IMP-5F656CB4',
        displayCode: 'KH-KIM-CHI',
        displayName: 'Kim Chi',
        phone: '0901234567',
        email: 'kimchi@example.com',
      },
      salesUser: {
        id: 'usr-sales',
        fullName: 'Đào Thị Sự',
        email: 'sales1.skyluxtravel@gmail.com',
      },
      operatorUser: {
        id: 'usr-op',
        fullName: 'Võ Nguyên Thục Nữ',
        email: 'op@skyluxtravel.vn',
      },
    });
    (estimatesService.getDossierEstimates as jest.Mock).mockResolvedValue({
      data: [
        {
          id: 'est-1',
          dossierId: 'dos-1',
          versionNo: 1,
          status: EstimateStatus.APPROVED,
          currency: 'VND',
          revenueLines: [
            {
              id: 'r1',
              description: 'Tour',
              quantity: 1,
              multiplier: 1,
              unitPrice: 5076000,
              grossAmount: 5076000,
              vatRate: 8,
            },
          ],
          costLines: [
            {
              id: 'c1',
              description: 'Xe',
              quantity: 1,
              multiplier: 1,
              unitPrice: 4644000,
              grossAmount: 4644000,
              vatRate: 8,
            },
          ],
        },
      ],
      meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
    });
    (estimatesService.getEstimate as jest.Mock).mockImplementation(async () => ({
      id: 'est-1',
      dossierId: 'dos-1',
      versionNo: 1,
      status: EstimateStatus.APPROVED,
      currency: 'VND',
      revenueLines: [
        {
          id: 'r1',
          description: 'Tour',
          quantity: 1,
          multiplier: 1,
          unitPrice: 5076000,
          grossAmount: 5076000,
          vatRate: 8,
        },
      ],
      costLines: [
        {
          id: 'c1',
          description: 'Xe',
          quantity: 1,
          multiplier: 1,
          unitPrice: 4644000,
          grossAmount: 4644000,
          vatRate: 8,
        },
      ],
    }));
    (workflowService.getWorkflowHistory as jest.Mock).mockResolvedValue({
      data: [
        {
          id: 'wf-1',
          action: 'APPROVE',
          actor: { fullName: 'Võ Nguyên Thục Nữ' },
          createdAt: '2026-12-14T08:23:00Z',
        },
      ],
    });
    (paymentsService.getFinanceSummary as jest.Mock).mockResolvedValue({
      data: {
        totalPaid: 1000000,
        totalReceivable: 5076000,
        remainingDebt: 4076000,
      },
    });

    const wrapper = createWrapper();
    render(<DossierDetailView dossierId="dos-1" />, { wrapper });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '203696-MINH-HUY' })).toBeInTheDocument();
    });

    // Exactly ONE "Sửa dự toán" link/button on the entire page
    const editLinks = screen.getAllByRole('link', { name: /Sửa dự toán/i });
    expect(editLinks).toHaveLength(1);
    expect(editLinks[0]).toHaveAttribute('href', '/dossiers/dos-1/edit-import');

    // Workflow card is compact by default and expands on click
    const workflowCard = screen.getByTestId('dossier-workflow-summary-card');
    expect(workflowCard).toHaveTextContent('Quy trình duyệt');
    expect(workflowCard).toHaveTextContent('Bước gần nhất:');
    expect(screen.queryByText('Lịch sử trạng thái')).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Xem toàn bộ quy trình & lịch sử/i }),
    );
    expect(screen.getByText('Lịch sử trạng thái')).toBeInTheDocument();

    // Unified financial strip contains Revenue, Cost, Profit, Paid, and Remaining Debt in ONE place
    const paymentGroup = screen.getByTestId('dossier-payment-summary-group');
    expect(paymentGroup).toHaveTextContent('Doanh thu');
    expect(paymentGroup).toHaveTextContent('Chi phí dự toán');
    expect(paymentGroup).toHaveTextContent('Lợi nhuận gộp');
    expect(paymentGroup).toHaveTextContent('Đã thu (Khách trả)');
    expect(paymentGroup).toHaveTextContent('Còn phải thu');

    // Customer contact info has clickable tel: and mailto: links
    const customerCard = screen.getByTestId('dossier-customer-summary-card');
    expect(customerCard).toHaveTextContent('KH-KIM-CHI');
    expect(screen.getByRole('link', { name: '0901234567' })).toHaveAttribute(
      'href',
      'tel:0901234567',
    );
    expect(
      screen.getByRole('link', { name: 'kimchi@example.com' }),
    ).toHaveAttribute('href', 'mailto:kimchi@example.com');

    // Duplicate cost & profit summary card inside overview tab is eliminated
    expect(screen.queryByTestId('dossier-cost-profit-summary-card')).not.toBeInTheDocument();
  });

  it('Part 3: EstimateCustomerContactCard shows live customer info and the historical contact snapshot', () => {
    render(
      <EstimateCustomerContactCard
        dossier={{
          id: 'dos-1',
          customerId: 'cust-1',
          customerName: 'Kim Chi',
        }}
        estimate={{
          id: 'est-1',
          dossierId: 'dos-1',
          versionNo: 1,
          status: EstimateStatus.APPROVED,
          currency: 'VND',
          createdAt: '2026-12-11T07:00:00Z',
          updatedAt: '2026-12-14T08:23:00Z',
          customerPhoneSnapshot: '0901112222',
          customerEmailSnapshot: 'old@kimchi.vn',
          contactSnapshotAt: '2026-12-14T08:23:00Z',
          dossier: {
            id: 'dos-1',
            customer: {
              id: 'cust-1',
              code: 'IMP-5F656CB4',
              displayCode: 'KH-KIM-CHI',
              displayName: 'Kim Chi',
              phone: '0909998888',
              email: 'new@kimchi.vn',
            },
          },
        }}
      />,
    );

    expect(screen.getByRole('link', { name: '0909998888' })).toHaveAttribute(
      'href',
      'tel:0909998888',
    );
    expect(screen.getByRole('link', { name: 'new@kimchi.vn' })).toHaveAttribute(
      'href',
      'mailto:new@kimchi.vn',
    );
    expect(
      screen.getByRole('link', { name: /Chỉnh sửa tại hồ sơ khách hàng/i }),
    ).toHaveAttribute('href', '/customers/cust-1');

    const snapshot = screen.getByTestId('estimate-contact-snapshot');
    expect(snapshot).toHaveTextContent('Bản chụp liên hệ lúc tạo/gửi duyệt');
    expect(snapshot).toHaveTextContent('14/12/2026');
    expect(snapshot).toHaveTextContent('0901112222');
    expect(snapshot).toHaveTextContent('old@kimchi.vn');
    expect(snapshot).toHaveTextContent('Hồ sơ khách hàng đã cập nhật mới hơn');
  });

  it('unwraps DisplayCodeHistory array cleanly when clicking Đổi mã and suppresses false contact warning without customer record', async () => {
    (dossiersService.getDossierDisplayCodeHistory as jest.Mock).mockResolvedValue([
      {
        id: 'hist-unwrap-1',
        organizationId: 'org-1',
        entityType: 'DOSSIER',
        entityId: 'dos-1',
        oldDisplayCode: 'IMP-203696',
        newDisplayCode: '203696-MINH-HUY',
        reason: 'Lịch sử hiển thị trực tiếp không bị mất do .data',
        changedByUser: { id: 'usr-sales', fullName: 'Đào Thị Sự' },
        entityStatusAtChange: 'APPROVED',
        createdAt: '2026-12-16T08:00:00Z',
      },
    ]);
    (dossiersService.getDossier as jest.Mock).mockResolvedValue({
      id: 'dos-1',
      code: 'IMP-203696',
      displayCode: '203696-MINH-HUY',
      name: 'Tour Đà Nẵng',
      status: 'APPROVED',
      salesUserId: 'usr-sales',
      createdBy: 'usr-sales',
      customer: {
        id: 'cust-1',
        displayCode: 'KH-KIM-CHI',
        displayName: 'Kim Chi',
      },
    });
    (estimatesService.getDossierEstimates as jest.Mock).mockResolvedValue({
      data: [],
      meta: { page: 1, limit: 100, total: 0, totalPages: 0 },
    });
    (workflowService.getWorkflowHistory as jest.Mock).mockResolvedValue({
      data: [],
    });
    (paymentsService.getFinanceSummary as jest.Mock).mockResolvedValue({
      data: { totalPaid: 0, totalReceivable: 0, remainingDebt: 0 },
    });

    const wrapper = createWrapper();
    render(<DossierDetailView dossierId="dos-1" />, { wrapper });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '203696-MINH-HUY' })).toBeInTheDocument();
    });
    // Metadata remains visible even when dossier has no estimate yet
    expect(screen.getByText('Điều hành & Khóa sổ')).toBeInTheDocument();
    expect(screen.getByText(/Ngày khóa sổ:/i)).toBeInTheDocument();
    // Unapproved dossier with zero receivable must NOT show misleading "Đã đủ công nợ"
    expect(screen.getByText(/Chưa phát sinh công nợ/i)).toBeInTheDocument();
    expect(screen.queryByText(/Đã đủ công nợ/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Đổi mã/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Lịch sử hiển thị trực tiếp không bị mất do \.data/),
      ).toBeInTheDocument();
    });

    // Absent customer object should not falsely flag snapshot drift
    render(
      <EstimateCustomerContactCard
        dossier={{ id: 'dos-no-cust' }}
        estimate={{
          id: 'est-no-cust',
          customerPhoneSnapshot: '0901112222',
          customerEmailSnapshot: 'old@kimchi.vn',
          contactSnapshotAt: '2026-12-14T08:23:00Z',
        }}
      />,
    );
    expect(
      screen.queryByText('Hồ sơ khách hàng đã cập nhật mới hơn'),
    ).not.toBeInTheDocument();
  });

  it('prefers dossier displayCode in DossierDangerDeleteModal and DossierPurgeModal', () => {
    render(
      <>
        <DossierDangerDeleteModal
          open
          dossier={{
            id: 'dos-danger',
            code: 'IMP-OLD',
            displayCode: 'VIP-DANGER-01',
            name: 'Tour VIP',
            status: 'APPROVED',
          }}
          onClose={jest.fn()}
          onConfirm={jest.fn()}
        />
        <DossierPurgeModal
          open
          dossier={{
            id: 'dos-purge',
            code: 'IMP-OLD-2',
            displayCode: 'VIP-PURGE-02',
            name: 'Tour Xóa Vĩnh Viễn',
          }}
          onClose={jest.fn()}
          onConfirm={jest.fn()}
        />
      </>,
    );

    expect(screen.getByText('VIP-DANGER-01')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Gõ đúng "VIP-DANGER-01" để mở khóa')).toBeInTheDocument();
    expect(screen.getByText('VIP-PURGE-02')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Gõ đúng "VIP-PURGE-02"')).toBeInTheDocument();
  });
});
