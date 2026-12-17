import React from 'react';
import { App } from 'antd';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  KpiCalculationMode,
  KpiMetricCategory,
  KpiPeriodType,
  KpiResultData,
  KpiTargetSource,
  KpiValueFormat,
} from '@/types/kpi';
import { ATTACHMENT_UPLOAD_LIMITS } from '@/types/attachment';

const mockPost = jest.fn();
const mockGet = jest.fn();

jest.mock('@/lib/http-transport', () => ({
  http: {
    get: (...args: any[]) => mockGet(...args),
    post: (...args: any[]) => mockPost(...args),
    patch: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
    getPaginated: jest.fn(),
  },
}));

const mockCompleteMutateAsync = jest.fn();
const mockDownloadMutateAsync = jest.fn();
const mockUseTargetEvidence = jest.fn();

jest.mock('@/hooks/use-kpis', () => ({
  useCompleteKpiTarget: () => ({
    mutateAsync: mockCompleteMutateAsync,
    isPending: false,
  }),
  useDownloadKpiAttachment: () => ({
    mutateAsync: mockDownloadMutateAsync,
    isPending: false,
  }),
  useTargetEvidence: (...args: any[]) => mockUseTargetEvidence(...args),
}));

jest.mock('@/hooks/use-kpi-scope-lookups', () => ({
  useKpiScopeLookups: () => ({}),
}));

jest.mock('@/hooks/use-tasks', () => ({
  useTasksList: () => ({ tasks: [] }),
}));

jest.mock('@/lib/stores/auth-store', () => ({
  useAuthStore: (selector: (s: any) => any) =>
    selector({
      user: {
        id: 'ceo-1',
        roles: ['CEO_ADMIN'],
        permissions: ['*'],
      },
    }),
}));

import { kpisService } from '@/services/kpis.service';
import KpiCompleteModal from '@/components/kpi/KpiCompleteModal';
import KpiEvidenceDrawer from '@/components/kpi/KpiEvidenceDrawer';

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <App>{ui}</App>
    </QueryClientProvider>,
  );
}

const sampleKpi: KpiResultData = {
  target: {
    id: 'target-event-1',
    organizationId: 'org-1',
    userId: 'sales-1',
    metricCode: 'KET_NOI_SU_KIEN',
    periodType: KpiPeriodType.MONTHLY,
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    targetValue: 3,
    source: KpiTargetSource.COMPANY_ASSIGNED,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    user: { id: 'sales-1', fullName: 'Phan Thị Thu', email: 'thu@skylux.vn' },
    metricMeta: {
      code: 'KET_NOI_SU_KIEN',
      name: 'KẾT NỐI SỰ KIỆN',
      category: KpiMetricCategory.ACTIVITY,
      unitLabel: 'sự kiện',
      valueFormat: KpiValueFormat.COUNT,
      calculationMode: KpiCalculationMode.TASK_DRIVEN,
      isSystem: false,
      isActive: true,
    },
  },
  actualValue: 1,
  achievementRate: 33.33,
  isLocked: false,
};

describe('KPI Attachments (Ticket 02)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('kpisService multipart serialization & download URL', () => {
    it('posts FormData with multipart timeout when files are provided, and JSON otherwise', async () => {
      mockPost.mockResolvedValue({ data: sampleKpi, meta: {} });
      const file = new File(['%PDF-1.4'], 'bao-cao.pdf', {
        type: 'application/pdf',
      });

      await kpisService.completeKpiTarget('target-event-1', {
        incrementBy: 2,
        note: 'Báo cáo sự kiện Q4',
        files: [file],
      });

      expect(mockPost).toHaveBeenCalledTimes(1);
      const [url, body, opts] = mockPost.mock.calls[0];
      expect(url).toBe('/kpis/targets/target-event-1/complete');
      expect(body).toBeInstanceOf(FormData);
      expect((body as FormData).get('incrementBy')).toBe('2');
      expect((body as FormData).get('note')).toBe('Báo cáo sự kiện Q4');
      expect((body as FormData).getAll('files')).toHaveLength(1);
      expect(opts).toMatchObject({
        timeout: ATTACHMENT_UPLOAD_LIMITS.multipartTimeoutMs,
      });

      await kpisService.completeKpiTarget('target-event-1', {
        incrementBy: 1,
        note: 'Chỉ ghi chú',
      });
      const [, jsonBody, jsonOpts] = mockPost.mock.calls[1];
      expect(jsonBody).toEqual({ incrementBy: 1, note: 'Chỉ ghi chú' });
      expect(jsonOpts).toEqual({ signal: undefined });

      mockGet.mockResolvedValue({
        downloadUrl: '/api/files/download?token=abc',
        expiresIn: 600,
        fileName: 'bao-cao.pdf',
        mimeType: 'application/pdf',
      });
      await kpisService.getAttachmentDownloadUrl('target-event-1', 'att-1');
      expect(mockGet).toHaveBeenCalledWith(
        '/kpis/targets/target-event-1/attachments/att-1/download-url',
        { signal: undefined },
      );
    });
  });

  describe('KpiCompleteModal & AttachmentUploadField', () => {
    it('validates file rules client-side, cancels without uploading, and submits selected Office/PDF files on confirm', async () => {
      mockCompleteMutateAsync.mockResolvedValue({ data: sampleKpi });
      const onCancel = jest.fn();

      renderWithQuery(
        <KpiCompleteModal open kpi={sampleKpi} onCancel={onCancel} />,
      );

      const selectFiles = (filesToSelect: File[]) => {
        const input = document.querySelector(
          'input[type="file"]',
        ) as HTMLInputElement;
        expect(input).toBeTruthy();
        fireEvent.change(input, { target: { files: filesToSelect } });
      };

      // Unsupported .svg should be ignored without adding to list
      const badSvg = new File(['<svg/>'], 'xss.svg', { type: 'image/svg+xml' });
      selectFiles([badSvg]);
      expect(screen.queryByText('xss.svg')).toBeNull();

      // Oversized file (> 10 MB) should be ignored
      const oversized = new File(['x'], 'big.pdf', { type: 'application/pdf' });
      Object.defineProperty(oversized, 'size', {
        value: ATTACHMENT_UPLOAD_LIMITS.maxFileSizeBytes + 1024,
      });
      selectFiles([oversized]);
      expect(screen.queryByText('big.pdf')).toBeNull();

      // Multi-file single batch drop > 25 MB: p1 (9 MB) + p2 (9 MB) kept, p3 (9 MB) rejected
      const makeSizedPdf = (name: string, bytes: number) => {
        const f = new File(['%PDF'], name, { type: 'application/pdf' });
        Object.defineProperty(f, 'size', { value: bytes });
        return f;
      };
      const f1 = makeSizedPdf('p1.pdf', 9 * 1024 * 1024);
      const f2 = makeSizedPdf('p2.pdf', 9 * 1024 * 1024);
      const f3 = makeSizedPdf('p3.pdf', 9 * 1024 * 1024);

      selectFiles([f1, f2, f3]);

      expect(await screen.findByText('p1.pdf')).toBeInTheDocument();
      expect(screen.getByText('p2.pdf')).toBeInTheDocument();
      expect(screen.queryByText('p3.pdf')).toBeNull();

      // Cancel triggers zero upload calls
      fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(mockCompleteMutateAsync).not.toHaveBeenCalled();

      // Select valid PPTX and confirm
      const validPptx = new File(['PK'], 'deck.pptx', {
        type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      });
      selectFiles([validPptx]);
      expect(await screen.findByText('deck.pptx')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /xác nhận hoàn tất/i }));

      await waitFor(() => {
        expect(mockCompleteMutateAsync).toHaveBeenCalledWith({
          targetId: 'target-event-1',
          data: expect.objectContaining({
            incrementBy: 1,
            files: expect.arrayContaining([
              expect.objectContaining({ name: 'deck.pptx' }),
            ]),
          }),
        });
      });
    });
  });

  describe('KpiEvidenceDrawer attachment chips & download trigger', () => {
    it('displays attached files inside TASK_DRIVEN completion entries and triggers signed download on click', async () => {
      mockDownloadMutateAsync.mockResolvedValue({
        downloadUrl: '/api/files/download?token=signed',
        expiresIn: 600,
        fileName: 'bao-cao-su-kien.pptx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      });

      mockUseTargetEvidence.mockReturnValue({
        isLoading: false,
        isError: false,
        data: {
          data: {
            target: sampleKpi.target,
            evidenceType: 'TASK_DRIVEN',
            items: [
              {
                kind: 'COMPLETION',
                id: 'log-1',
                completedAt: '2026-12-14T10:00:00Z',
                incrementBy: 1,
                note: 'Đính kèm slide sự kiện',
                source: 'ONE_CLICK',
                contributedValue: 1,
                attachments: [
                  {
                    id: 'att-99',
                    entityType: 'KPI_COMPLETION_LOG',
                    entityId: 'log-1',
                    originalName: 'bao-cao-su-kien.pptx',
                    mimeType:
                      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                    fileSize: 524288,
                    uploadedBy: 'sales-1',
                    createdAt: '2026-12-14T10:00:00Z',
                  },
                ],
              },
            ],
            summary: {
              totalCount: 1,
              totalValue: 1,
              recordedActualValue: 1,
              isLocked: false,
            },
          },
          meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        },
      });

      renderWithQuery(
        <KpiEvidenceDrawer open kpi={sampleKpi} onClose={jest.fn()} />,
      );

      const chipBtn = await screen.findByRole('button', {
        name: /bao-cao-su-kien\.pptx/i,
      });
      fireEvent.click(chipBtn);

      await waitFor(() => {
        expect(mockDownloadMutateAsync).toHaveBeenCalledWith({
          targetId: 'target-event-1',
          attachmentId: 'att-99',
        });
      });
    });
  });
});
