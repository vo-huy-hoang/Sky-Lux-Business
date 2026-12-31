import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { App as AntdApp } from 'antd';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  OperatorNotesCard,
  parseImportReconciliationNote,
} from '@/components/dossiers/detail/components/OperatorNotesCard';
import { canEditDossierNote } from '@/lib/authorization-policy';
import { useAuthStore } from '@/lib/stores/auth-store';
import { dossiersService } from '@/services/dossiers.service';

jest.mock('@ant-design/icons', () => ({
  FileExcelOutlined: () => <span data-testid="file-excel-icon" />,
  MessageOutlined: () => <span data-testid="message-icon" />,
  UserOutlined: () => <span data-testid="user-icon" />,
  EditOutlined: () => <span data-testid="edit-icon" />,
  CheckCircleOutlined: () => <span data-testid="check-circle-icon" />,
  ExclamationCircleOutlined: () => <span data-testid="exclamation-icon" />,
  LockOutlined: () => <span data-testid="lock-icon" />,
}));

jest.mock('@/services/dossiers.service', () => ({
  dossiersService: {
    updateDossier: jest.fn(),
  },
}));

const renderWithProviders = (ui: React.ReactElement) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AntdApp>{ui}</AntdApp>
    </QueryClientProvider>,
  );
};

describe('parseImportReconciliationNote', () => {
  it('parses structured Excel reconciliation fields, strips Delta suffix, and formats raw amounts safely', () => {
    const parsed = parseImportReconciliationNote(
      'Import từ: ĐÀO SỰ - DỰ TRÙ.xlsx; Doanh thu nguồn: 3050000; Chi phí nguồn: 2.894.204 đ; Lợi nhuận nguồn: 133.796 đ; Đối soát tài chính: ROUNDING_TOLERANCE (Delta DT: 0 đ, Delta CP: 0 đ, Delta LN: 0 đ); Lựa chọn đối soát: USE_CALCULATED',
      'VND',
    );

    expect(parsed.isImportLog).toBe(true);
    expect(parsed.fileName).toBe('ĐÀO SỰ - DỰ TRÙ.xlsx');
    expect(parsed.sourceRevenue).toBe('3.050.000 đ');
    expect(parsed.sourceCost).toBe('2.894.204 đ');
    expect(parsed.sourceProfit).toBe('133.796 đ');
    expect(parsed.reconStatus).toBe('ROUNDING_TOLERANCE');
    expect(parsed.reconLabel).toBe('Chênh lệch làm tròn');
    expect(parsed.reconTone).toBe('warning');
    expect(parsed.isAnomaly).toBe(true);
    expect(parsed.resolutionNote).toBe('Giữ số hệ thống tính');
    expect(parsed.extraLines).toEqual([]);
  });

  it('returns non-import result for plain operational notes even if phrase "Import từ" appears mid-sentence', () => {
    const parsed = parseImportReconciliationNote(
      'Khách ăn chay cả đoàn; dữ liệu đối chiếu Import từ bảng cũ.',
    );
    expect(parsed.isImportLog).toBe(false);
    expect(parsed.isAnomaly).toBe(false);
    expect(parsed.cleanedText).toBe(
      'Khách ăn chay cả đoàn; dữ liệu đối chiếu Import từ bảng cũ.',
    );
  });

  it('preserves VNĐ suffix, maps backend resolution enum, and uses Vietnamese fallback for unknown reconStatus', () => {
    const parsed = parseImportReconciliationNote(
      'Import từ: TOUR.xlsx\nDoanh thu nguồn: 3.050.000 VNĐ\nĐối soát tài chính: UNKNOWN_FLAG\nLựa chọn đối soát: PRESERVE_EXCEL_SUMMARY',
      'VND',
    );
    expect(parsed.isImportLog).toBe(true);
    expect(parsed.sourceRevenue).toBe('3.050.000 VNĐ');
    expect(parsed.reconLabel).toBe('Cần kiểm tra đối soát');
    expect(parsed.isAnomaly).toBe(true);
    expect(parsed.resolutionNote).toBe('Giữ tổng hợp gốc từ file Excel');
  });
});

describe('canEditDossierNote', () => {
  const baseDossier = {
    id: 'dos-1',
    status: 'APPROVED',
    salesUserId: 'sales-1',
    operatorUserId: 'op-1',
    createdBy: 'sales-1',
  };

  it('allows CEO_ADMIN and OPERATOR with dossier.update even after APPROVED, but blocks LOCKED', () => {
    expect(
      canEditDossierNote(
        { id: 'ceo-1', roles: ['CEO_ADMIN'], permissions: [] },
        baseDossier,
      ),
    ).toBe(true);

    expect(
      canEditDossierNote(
        { id: 'op-2', roles: ['OPERATOR'], permissions: ['dossier.update'] },
        baseDossier,
      ),
    ).toBe(true);

    expect(
      canEditDossierNote(
        { id: 'ceo-1', roles: ['CEO_ADMIN'], permissions: ['*'] },
        { ...baseDossier, status: 'LOCKED' },
      ),
    ).toBe(false);
  });

  it('allows SALES owner with dossier.update and blocks non-owner or missing permission', () => {
    expect(
      canEditDossierNote(
        { id: 'sales-1', roles: ['SALES'], permissions: ['dossier.update'] },
        baseDossier,
      ),
    ).toBe(true);

    expect(
      canEditDossierNote(
        { id: 'sales-other', roles: ['SALES'], permissions: ['dossier.update'] },
        baseDossier,
      ),
    ).toBe(false);

    expect(
      canEditDossierNote(
        { id: 'op-1', roles: ['OPERATOR'], permissions: ['dossier.view.all'] },
        baseDossier,
      ),
    ).toBe(false);
  });
});

describe('OperatorNotesCard inline editing & separation from Excel log', () => {
  const importEstimate = {
    id: 'est-1',
    currency: 'VND',
    note: 'Import từ: ĐÀO SỰ - DỰ TRÙ.xlsx\nDoanh thu nguồn: 3.050.000 đ\nChi phí nguồn: 2.894.204 đ\nLợi nhuận nguồn: 133.796 đ\nĐối soát tài chính: MATCHED',
    updatedAt: '2026-12-19T10:18:00Z',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: 'op-1',
        fullName: 'Nguyễn Điều Hành',
        roles: ['OPERATOR'],
        permissions: ['dossier.update', 'dossier.view.all'],
      } as any,
      isAuthenticated: true,
    });
  });

  it('allows adding a human operational note inline without overwriting the Excel reconciliation bar', async () => {
    (dossiersService.updateDossier as jest.Mock).mockResolvedValueOnce({
      id: 'dos-1',
      note: 'Đã chốt cọc xe 7 chỗ, khách yêu cầu ăn chay.',
      version: 4,
    });

    renderWithProviders(
      <OperatorNotesCard
        estimate={importEstimate}
        dossier={{
          id: 'dos-1',
          status: 'IN_REVIEW',
          version: 3,
          operatorUser: { fullName: 'Nguyễn Điều Hành' },
        }}
      />,
    );

    expect(screen.getByTestId('operator-import-log-bar')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: /Thêm ghi chú điều hành/i }),
    );

    const textarea = screen.getByRole('textbox', {
      name: 'Nội dung ghi chú điều hành',
    });
    fireEvent.change(textarea, {
      target: { value: '  Đã chốt cọc xe 7 chỗ, khách yêu cầu ăn chay.  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Lưu ghi chú/i }));

    await waitFor(() => {
      expect(dossiersService.updateDossier).toHaveBeenCalledWith('dos-1', {
        note: 'Đã chốt cọc xe 7 chỗ, khách yêu cầu ăn chay.',
        version: 3,
      });
    });

    // Excel reconciliation bar remains completely intact
    expect(screen.getByTestId('operator-import-log-bar')).toBeInTheDocument();
  });

  it('shows human note prominently above collapsed Excel bar, supports Edit + Ctrl+Enter save and Esc cancel', async () => {
    (dossiersService.updateDossier as jest.Mock).mockResolvedValueOnce({
      id: 'dos-1',
      note: 'Đã cập nhật lịch đón sân bay 08:30',
      version: 5,
    });

    renderWithProviders(
      <OperatorNotesCard
        estimate={importEstimate}
        dossier={{
          id: 'dos-1',
          status: 'APPROVED',
          version: 4,
          note: 'Khách yêu cầu ăn chay.',
          operatorUser: { fullName: 'Nguyễn Điều Hành' },
          updatedAt: '2026-12-19T12:00:00Z',
        }}
      />,
    );

    expect(screen.getByTestId('operator-human-note-card')).toBeInTheDocument();
    expect(screen.getByText('Khách yêu cầu ăn chay.')).toBeInTheDocument();
    expect(screen.getByTestId('operator-import-log-bar')).toBeInTheDocument();
    // Should not show duplicate quick-add button in Excel bar when human note already exists
    expect(
      screen.queryByRole('button', { name: /Thêm ghi chú điều hành/i }),
    ).not.toBeInTheDocument();

    // Open editor and test Escape cancel
    fireEvent.click(screen.getByRole('button', { name: /^Sửa$/i }));
    const textarea1 = screen.getByRole('textbox', {
      name: 'Nội dung ghi chú điều hành',
    });
    fireEvent.keyDown(textarea1, { key: 'Escape' });
    expect(screen.queryByTestId('operator-note-editor')).not.toBeInTheDocument();
    expect(dossiersService.updateDossier).not.toHaveBeenCalled();

    // Re-open editor and save via Ctrl+Enter
    fireEvent.click(screen.getByRole('button', { name: /^Sửa$/i }));
    const textarea2 = screen.getByRole('textbox', {
      name: 'Nội dung ghi chú điều hành',
    });
    fireEvent.change(textarea2, {
      target: { value: 'Đã cập nhật lịch đón sân bay 08:30' },
    });
    fireEvent.keyDown(textarea2, { key: 'Enter', ctrlKey: true });

    await waitFor(() => {
      expect(dossiersService.updateDossier).toHaveBeenCalledWith('dos-1', {
        note: 'Đã cập nhật lịch đón sân bay 08:30',
        version: 4,
      });
    });
  });

  it('hides edit and add triggers when dossier is LOCKED', () => {
    renderWithProviders(
      <OperatorNotesCard
        estimate={importEstimate}
        isLocked
        dossier={{
          id: 'dos-1',
          status: 'LOCKED',
          note: 'Ghi chú đã chốt trước khi khóa.',
          operatorUser: { fullName: 'Nguyễn Điều Hành' },
        }}
      />,
    );

    expect(
      screen.getByText('Ghi chú đã chốt trước khi khóa.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Sửa$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Thêm ghi chú/i }),
    ).not.toBeInTheDocument();
  });
});
