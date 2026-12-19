import '@testing-library/jest-dom';
import React from 'react';
import { screen, fireEvent, act, waitFor } from '@testing-library/react';
import { ImportConfirmedResult } from '@/app/(main)/imports/components/ImportConfirmedResult';
import {
  resolveMultiConfirmedDossiersViewModel,
  resolveSingleConfirmedDossierViewModel,
} from '@/app/(main)/imports/components/confirmed-result-view-model';
import { ImportErrorSidebar } from '@/app/(main)/imports/components/ImportErrorSidebar';
import { useImportWizardStore } from '@/lib/stores/import-wizard-store';
import { DossierStatus } from '@/lib/dossier-status-metadata';
import { ConfirmImportResponse, ImportSession } from '@/types/import';
import {
  createFakeHttpTransport,
  FakeHttpTransport,
  renderWithProviders,
} from './test-utils';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

describe('Ticket 02: ImportConfirmedResult Actionable Success Hub', () => {
  const mockOnResetSession = jest.fn();
  let transport: FakeHttpTransport;

  beforeEach(() => {
    jest.clearAllMocks();
    transport = createFakeHttpTransport();
    Object.assign(navigator, {
      clipboard: {
        writeText: jest.fn().mockImplementation(() => Promise.resolve()),
      },
    });
  });

  it('renders single-tour actionable hub with deep-link CTA, revenue, and customer info', async () => {
    const singleTourResult: ConfirmImportResponse = {
      message: 'Import hoàn tất',
      importedRowsCount: 15,
      createdDossiers: [
        {
          dossierId: 'dossier-abc-123',
          code: 'DOS-2026-TOUR01',
          customerName: 'Công ty Cổ phần Alpha',
          totalRevenue: 150000000,
          totalCost: 110000000,
          hasDuplicateWarning: false,
        },
      ],
    };

    renderWithProviders(
      <ImportConfirmedResult
        confirmedResult={singleTourResult}
        onResetSession={mockOnResetSession}
      />,
      { transport },
    );

    expect(
      screen.getByText('Nhập dữ liệu dự toán thành công!'),
    ).toBeInTheDocument();
    expect(screen.getByText('DOS-2026-TOUR01')).toBeInTheDocument();
    expect(
      screen.getByText('Khách hàng: Công ty Cổ phần Alpha'),
    ).toBeInTheDocument();

    expect(screen.getByText('150.000.000 ₫')).toBeInTheDocument();
    expect(screen.getByText('110.000.000 ₫')).toBeInTheDocument();

    const primaryCta = screen.getByText(
      /Vào xem & gửi duyệt Tour ngay: DOS-2026-TOUR01/,
    );
    expect(primaryCta).toBeInTheDocument();

    fireEvent.click(primaryCta);
    expect(mockPush).toHaveBeenCalledWith('/dossiers/dossier-abc-123');

    const copyButton = screen.getByLabelText('Sao chép mã tour');
    await act(async () => {
      fireEvent.click(copyButton);
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      'DOS-2026-TOUR01',
    );
  });

  it('renders duplicate warning alert when created tour has duplicate warnings flagged', () => {
    const tourWithWarning: ConfirmImportResponse = {
      message: 'Import hoàn tất',
      importedRowsCount: 10,
      createdDossiers: [
        {
          dossierId: 'dossier-dup-999',
          code: 'DOS-2026-DUP01',
          customerName: 'Tập đoàn Beta',
          totalRevenue: 80000000,
          totalCost: 60000000,
          hasDuplicateWarning: true,
        },
      ],
    };

    renderWithProviders(
      <ImportConfirmedResult
        confirmedResult={tourWithWarning}
        onResetSession={mockOnResetSession}
      />,
      { transport },
    );

    expect(
      screen.getByText('Lưu ý cảnh báo trùng lặp'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Hồ sơ này có thông tin trùng lặp với tour đã tồn tại trong hệ thống/),
    ).toBeInTheDocument();
  });

  it('renders multi-tour breakdown table with individual deep links when multiple tours are created', () => {
    const multiTourResult: ConfirmImportResponse = {
      message: 'Import hoàn tất',
      importedRowsCount: 25,
      createdDossiers: [
        {
          dossierId: 'tour-1',
          code: 'DOS-2026-MULTI-01',
          customerName: 'Khách hàng 1',
          totalRevenue: 50000000,
          totalCost: 35000000,
          hasDuplicateWarning: false,
        },
        {
          dossierId: 'tour-2',
          code: 'DOS-2026-MULTI-02',
          customerName: 'Khách hàng 2',
          totalRevenue: 75000000,
          totalCost: 55000000,
          hasDuplicateWarning: true,
        },
      ],
    };

    renderWithProviders(
      <ImportConfirmedResult
        confirmedResult={multiTourResult}
        onResetSession={mockOnResetSession}
      />,
      { transport },
    );

    expect(
      screen.getByText(/Nhập dữ liệu thành công \(2 tour đã tạo\)/),
    ).toBeInTheDocument();

    expect(screen.getByText('DOS-2026-MULTI-01')).toBeInTheDocument();
    expect(screen.getByText('DOS-2026-MULTI-02')).toBeInTheDocument();
    expect(screen.getByText('Trùng lặp hồ sơ')).toBeInTheDocument();

    const viewButtons = screen.getAllByText('Vào xem Tour');
    expect(viewButtons).toHaveLength(2);

    fireEvent.click(viewButtons[0]);
    expect(mockPush).toHaveBeenCalledWith('/dossiers/tour-1');
  });

  it('renders fallback result card when createdDossiers is empty or legacy', () => {
    const legacySession: ImportSession = {
      id: 'sess-old',
      organizationId: 'org-1',
      fileName: 'old.xlsx',
      fileUrl: '',
      fileSize: 1000,
      status: 'CONFIRMED',
      uploadedBy: 'user-1',
      totalRows: 5,
      processedRows: 5,
      validRows: 5,
      errorRows: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    renderWithProviders(
      <ImportConfirmedResult
        session={legacySession}
        onResetSession={mockOnResetSession}
      />,
      { transport },
    );

    expect(screen.getByText('Nhập dữ liệu thành công')).toBeInTheDocument();
    expect(
      screen.getByText(/Toàn bộ 5 hồ sơ và thông tin khách hàng đã được lưu trữ thành công/),
    ).toBeInTheDocument();

    const dossiersButton = screen.getByText('Xem danh sách hồ sơ');
    fireEvent.click(dossiersButton);
    expect(mockPush).toHaveBeenCalledWith('/dossiers');

    const resetBtn = screen.getByText('Import file khác');
    fireEvent.click(resetBtn);
    expect(mockOnResetSession).toHaveBeenCalled();
  });

  it('submits a newly created single DRAFT dossier directly via "Gửi điều hành duyệt" and shows submitted tag', async () => {
    transport.on('POST', '/dossiers/dossier-abc-123/submit', () => ({
      data: { id: 'dossier-abc-123', status: 'SUBMITTED' },
    }));
    const singleTourResult: ConfirmImportResponse = {
      message: 'Import hoàn tất',
      importedRowsCount: 15,
      createdDossiers: [
        {
          dossierId: 'dossier-abc-123',
          code: 'DOS-2026-TOUR01',
          customerName: 'Công ty Cổ phần Alpha',
          totalRevenue: 150000000,
          totalCost: 110000000,
          hasDuplicateWarning: false,
        },
      ],
    };

    renderWithProviders(
      <ImportConfirmedResult
        confirmedResult={singleTourResult}
        onResetSession={mockOnResetSession}
      />,
      { transport },
    );

    const submitBtn = screen.getByRole('button', {
      name: /Gửi điều hành duyệt/i,
    });
    expect(submitBtn).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(submitBtn);
    });

    await waitFor(() => {
      expect(transport.post).toHaveBeenCalledWith(
        '/dossiers/dossier-abc-123/submit',
        {},
        undefined,
      );
      expect(screen.getByText('Đã gửi điều hành duyệt')).toBeInTheDocument();
    });
  });

  it('supports per-row "Gửi điều hành duyệt" in multi-tour table when created in DRAFT', async () => {
    transport.on('POST', '/dossiers/tour-1/submit', () => ({
      data: { id: 'tour-1', status: 'SUBMITTED' },
    }));
    const multiTourResult: ConfirmImportResponse = {
      message: 'Import hoàn tất',
      importedRowsCount: 25,
      createdDossiers: [
        {
          dossierId: 'tour-1',
          code: 'DOS-2026-MULTI-01',
          customerName: 'Khách hàng 1',
          totalRevenue: 50000000,
          totalCost: 35000000,
          hasDuplicateWarning: false,
        },
        {
          dossierId: 'tour-2',
          code: 'DOS-2026-MULTI-02',
          customerName: 'Khách hàng 2',
          totalRevenue: 75000000,
          totalCost: 55000000,
          hasDuplicateWarning: false,
        },
      ],
    };

    renderWithProviders(
      <ImportConfirmedResult
        confirmedResult={multiTourResult}
        onResetSession={mockOnResetSession}
      />,
      { transport },
    );

    const submitButtons = screen.getAllByRole('button', {
      name: /Gửi điều hành duyệt/i,
    });
    expect(submitButtons).toHaveLength(2);

    await act(async () => {
      fireEvent.click(submitButtons[0]);
    });

    await waitFor(() => {
      expect(transport.post).toHaveBeenCalledWith(
        '/dossiers/tour-1/submit',
        {},
        undefined,
      );
      expect(screen.getByText('Đã gửi điều hành duyệt')).toBeInTheDocument();
      expect(
        screen.getAllByRole('button', { name: /Gửi điều hành duyệt/i }),
      ).toHaveLength(1);
    });
  });

  it('hides "Gửi điều hành duyệt" when confirmedResult is already sentToOperations or underReview', () => {
    const submittedResult: ConfirmImportResponse = {
      message: 'Import hoàn tất',
      importedRowsCount: 5,
      sentToOperations: true,
      createdDossiers: [
        {
          dossierId: 'dossier-sent-1',
          code: 'DOS-2026-SENT',
          customerName: 'Khách hàng Sent',
          totalRevenue: 50000000,
          totalCost: 30000000,
          hasDuplicateWarning: false,
        },
      ],
    };

    renderWithProviders(
      <ImportConfirmedResult
        confirmedResult={submittedResult}
        onResetSession={mockOnResetSession}
      />,
      { transport },
    );

    expect(
      screen.queryByRole('button', { name: /Gửi điều hành duyệt/i }),
    ).not.toBeInTheDocument();
  });

  it('syncs with live APPROVED dossier data from session and hides draft submit CTAs + pre-confirm sidebar notes', () => {
    const confirmedSession: ImportSession = {
      id: 'sess-approved-live',
      organizationId: 'org-1',
      fileName: 'tour.xlsx',
      fileUrl: '',
      fileSize: 1024,
      status: 'CONFIRMED',
      uploadedBy: 'user-1',
      totalRows: 23,
      processedRows: 23,
      validRows: 23,
      errorRows: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdDossiers: [
        {
          dossierId: 'dossier-approved-1',
          code: 'IMP-ORIG',
          displayCode: '229827-B-PRODUCTIONS-NEW',
          status: 'APPROVED',
          customerName: 'Nguyễn Quốc Vũ (Đã cập nhật)',
          totalRevenue: 4266000,
          totalCost: 4158000,
          hasDuplicateWarning: true,
        },
      ],
    };

    const staleSnapshot: ConfirmImportResponse = {
      message: 'Import hoàn tất',
      importedRowsCount: 23,
      createdDossiers: [
        {
          dossierId: 'dossier-approved-1',
          code: 'IMP-ORIG',
          displayCode: '229827-B-PRODUCTIONS',
          customerName: 'Tên cũ',
          totalRevenue: 4266000,
          totalCost: 4158000,
          hasDuplicateWarning: true,
        },
      ],
    };

    renderWithProviders(
      <>
        <ImportConfirmedResult
          session={confirmedSession}
          confirmedResult={staleSnapshot}
          onResetSession={mockOnResetSession}
        />
        <ImportErrorSidebar
          session={confirmedSession}
          previewData={{
            data: [
              {
                id: 'row-1',
                sessionId: 'sess-approved-live',
                sheetName: 'Sheet1',
                rowNumber: 1,
                rawData: {},
                status: 'IMPORTED',
                hasWarning: true,
                warnings: [
                  {
                    type: 'DUPLICATE_ACTIVE_DOSSIER',
                    message: 'Trùng hồ sơ',
                  },
                ],
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
            ],
            meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
          }}
        />
      </>,
      { transport },
    );

    expect(
      screen.getByText('Hồ sơ từ lần nhập này đã được phê duyệt'),
    ).toBeInTheDocument();
    expect(screen.getByText('Đã duyệt')).toBeInTheDocument();
    expect(screen.getByText('229827-B-PRODUCTIONS-NEW')).toBeInTheDocument();
    expect(
      screen.getByText('Khách hàng: Nguyễn Quốc Vũ (Đã cập nhật)'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: /Xem chi tiết Tour: 229827-B-PRODUCTIONS-NEW/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Vào xem & gửi duyệt Tour ngay/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Vui lòng kiểm tra kỹ trước khi xác nhận nhập/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/Ghi nhận trùng thông tin tại thời điểm kiểm tra trước khi xác nhận nhập/i),
    ).toBeInTheDocument();
  });

  it('handles EDITING & SUPERSEDED in pure ViewModel, updates multi-tour title dynamically, replaces pre-confirm contact wording in confirmed sidebar, and clears confirmedResult on session switch', () => {
    const editingVm = resolveSingleConfirmedDossierViewModel(
      {
        dossierId: 'dos-editing',
        code: 'HS-EDIT',
        displayCode: 'TOUR-EDIT-01',
        status: DossierStatus.EDITING,
      },
      {},
    );
    expect(editingVm.heroTitle).toBe('Hồ sơ đang được chỉnh sửa trước khi gửi duyệt');
    expect(editingVm.primaryCtaLabel).toBe('Mở chỉnh sửa & gửi duyệt Tour: TOUR-EDIT-01');

    const supersededVm = resolveSingleConfirmedDossierViewModel(
      {
        dossierId: 'dos-sup',
        code: 'HS-SUP',
        status: DossierStatus.SUPERSEDED,
      },
      {},
    );
    expect(supersededVm.heroTitle).toBe('Hồ sơ từ lần nhập này đã được thay thế');

    const multiVm = resolveMultiConfirmedDossiersViewModel(
      [
        { dossierId: 'd-1', code: 'C-1', status: DossierStatus.APPROVED },
        { dossierId: 'd-2', code: 'C-2', status: DossierStatus.COMPLETED },
      ],
      10,
      {},
    );
    expect(multiVm.title).toBe('Các hồ sơ từ lần nhập này đã được phê duyệt (2 tour)');

    const store = useImportWizardStore.getState();
    store.resetSession();
    store.setCurrentSessionId('sess-old');
    store.setConfirmedResult({
      message: 'ok',
      importedRowsCount: 1,
      createdDossiers: [{ dossierId: 'd-old', code: 'OLD' }],
    });
    expect(useImportWizardStore.getState().confirmedResult).not.toBeNull();
    store.setCurrentSessionId('sess-new');
    expect(useImportWizardStore.getState().confirmedResult).toBeNull();

    renderWithProviders(
      <ImportErrorSidebar
        session={{
          id: 'sess-confirmed-contact',
          organizationId: 'org-1',
          fileName: 'tour.xlsx',
          fileUrl: '',
          fileSize: 1024,
          status: 'CONFIRMED',
          uploadedBy: 'user-1',
          totalRows: 1,
          processedRows: 1,
          validRows: 1,
          errorRows: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }}
        previewData={{
          data: [
            {
              id: 'row-c-1',
              sessionId: 'sess-confirmed-contact',
              sheetName: 'DỰ TOÁN',
              rowNumber: 1,
              rawData: { __importFormat: 'SKYLUX_CUSTOMER_BUDGET' },
              normalizedData: {
                importFormat: 'SKYLUX_CUSTOMER_BUDGET',
                customerName: 'Anh Min',
                email: 'invoice@satguru.com',
                phone: '',
                warnings: [
                  {
                    type: 'MISSING_CUSTOMER_CONTACT',
                    missingFields: ['phone'],
                    message:
                      'Khách hàng chưa có số điện thoại. Bạn vẫn có thể tiếp tục hoặc bổ sung trước khi xác nhận import.',
                  },
                ],
              },
              status: 'IMPORTED',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
        }}
      />,
      { transport },
    );

    expect(screen.getByText('Thiếu thông tin liên hệ khách hàng')).toBeInTheDocument();
    expect(screen.queryByText(/trước khi xác nhận import/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Bạn có thể cập nhật trực tiếp trong hồ sơ khách hàng/i),
    ).toBeInTheDocument();
  });
});
