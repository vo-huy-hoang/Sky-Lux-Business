import React from 'react';
import { App } from 'antd';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ATTACHMENT_UPLOAD_LIMITS } from '@/types/attachment';
import {
  KpiCalculationMode,
  KpiMetricCategory,
  KpiPeriodType,
  KpiResultData,
  KpiTargetSource,
  KpiValueFormat,
} from '@/types/kpi';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockDelete = jest.fn();

jest.mock('@/lib/http-transport', () => ({
  http: {
    get: (...args: any[]) => mockGet(...args),
    post: (...args: any[]) => mockPost(...args),
    patch: jest.fn(),
    put: jest.fn(),
    delete: (...args: any[]) => mockDelete(...args),
    getPaginated: jest.fn(),
  },
}));

const mockUseTaskDetail = jest.fn();
const mockUploadTaskMutateAsync = jest.fn();
const mockDeleteTaskMutateAsync = jest.fn();
const mockDownloadTaskMutateAsync = jest.fn();

jest.mock('@/hooks/use-tasks', () => ({
  useTaskDetail: (...args: any[]) => mockUseTaskDetail(...args),
  useTasksList: () => ({ tasks: [], isLoading: false }),
  useUploadTaskAttachments: () => ({
    mutateAsync: mockUploadTaskMutateAsync,
    isPending: false,
  }),
  useDeleteTaskAttachment: () => ({
    mutateAsync: mockDeleteTaskMutateAsync,
    isPending: false,
  }),
  useDownloadTaskAttachment: () => ({
    mutateAsync: mockDownloadTaskMutateAsync,
    isPending: false,
  }),
}));

const mockUseTargetEvidence = jest.fn();
const mockDownloadKpiMutateAsync = jest.fn();

jest.mock('@/hooks/use-kpis', () => ({
  useKpiMe: () => ({ data: { data: [] }, isLoading: false }),
  useAllKpis: () => ({ data: { data: [] }, isLoading: false }),
  useTargetEvidence: (...args: any[]) => mockUseTargetEvidence(...args),
  useDownloadKpiAttachment: () => ({
    mutateAsync: mockDownloadKpiMutateAsync,
    isPending: false,
  }),
}));

jest.mock('@/hooks/use-kpi-scope-lookups', () => ({
  useKpiScopeLookups: () => ({}),
}));

jest.mock('@/lib/stores/auth-store', () => ({
  useAuthStore: (selector: (s: any) => any) =>
    selector({
      user: {
        id: 'sales-1',
        roles: ['SALES'],
        permissions: ['task.manage', 'task.view', 'kpi.view'],
      },
      isExecutiveAdmin: () => false,
    }),
}));

import { tasksService } from '@/services/tasks.service';
import TaskDetailDrawer from '@/app/(main)/tasks/components/TaskDetailDrawer';
import KpiEvidenceDrawer from '@/components/kpi/KpiEvidenceDrawer';

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <App>{ui}</App>
    </QueryClientProvider>,
  );
}

describe('Task Attachments & KPI Inheritance (Ticket 03)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('tasksService attachment endpoints', () => {
    it('uploads multipart attachments, supports files on completeTask, deletes, and fetches download URL', async () => {
      const file = new File(['PK'], 'tai-lieu.docx', {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });

      mockPost.mockResolvedValueOnce({
        data: [{ id: 'att-1', originalName: 'tai-lieu.docx' }],
        meta: {},
      });
      const uploaded = await tasksService.uploadAttachments('task-1', [file]);
      expect(uploaded).toHaveLength(1);
      const [uploadUrl, uploadBody, uploadOpts] = mockPost.mock.calls[0];
      expect(uploadUrl).toBe('/tasks/task-1/attachments');
      expect(uploadBody).toBeInstanceOf(FormData);
      expect((uploadBody as FormData).getAll('files')).toHaveLength(1);
      expect(uploadOpts).toEqual({
        timeout: ATTACHMENT_UPLOAD_LIMITS.multipartTimeoutMs,
      });

      mockPost.mockResolvedValueOnce({
        data: { id: 'task-1', status: 'COMPLETED' },
        meta: {},
      });
      await tasksService.completeTask('task-1', {
        comment: 'Hoàn tất gửi báo giá',
        files: [file],
      });
      const [completeUrl, completeBody, completeOpts] = mockPost.mock.calls[1];
      expect(completeUrl).toBe('/tasks/task-1/complete');
      expect(completeBody).toBeInstanceOf(FormData);
      expect((completeBody as FormData).get('comment')).toBe('Hoàn tất gửi báo giá');
      expect(completeOpts).toEqual({
        timeout: ATTACHMENT_UPLOAD_LIMITS.multipartTimeoutMs,
      });

      mockDelete.mockResolvedValueOnce({ deleted: true });
      await tasksService.deleteAttachment('task-1', 'att-1');
      expect(mockDelete).toHaveBeenCalledWith('/tasks/task-1/attachments/att-1');

      mockGet.mockResolvedValueOnce({
        downloadUrl: '/api/files/download?token=t1',
        expiresIn: 600,
        fileName: 'tai-lieu.docx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const signed = await tasksService.getAttachmentDownloadUrl('task-1', 'att-1');
      expect(mockGet).toHaveBeenCalledWith(
        '/tasks/task-1/attachments/att-1/download-url',
        { signal: undefined },
      );
      expect(signed.downloadUrl).toBe('/api/files/download?token=t1');
    });
  });

  describe('TaskDetailDrawer attachments section', () => {
    it('renders, downloads, deletes, and uploads task report attachments', async () => {
      mockUseTaskDetail.mockReturnValue({
        data: {
          id: 'task-att-1',
          title: 'Gặp đối tác TA miền Nam',
          priority: 'HIGH',
          status: 'IN_PROGRESS',
          progressPercent: 50,
          attachments: [
            {
              id: 'att-existing-1',
              entityType: 'TASK',
              entityId: 'task-att-1',
              originalName: 'ho-so-doi-tac.pdf',
              mimeType: 'application/pdf',
              fileSize: 102400,
              uploadedBy: 'sales-1',
              createdAt: '2026-12-14T00:00:00Z',
            },
          ],
        },
        isLoading: false,
      });
      mockDownloadTaskMutateAsync.mockResolvedValue({
        downloadUrl: '/api/files/download?token=task-att',
      });
      mockDeleteTaskMutateAsync.mockResolvedValue({ deleted: true });
      mockUploadTaskMutateAsync.mockResolvedValue([]);

      renderWithQuery(
        <TaskDetailDrawer taskId="task-att-1" onClose={jest.fn()} />,
      );

      // Download existing chip
      const downloadBtn = await screen.findByRole('button', {
        name: 'Tải xuống ho-so-doi-tac.pdf',
      });
      fireEvent.click(downloadBtn);
      await waitFor(() => {
        expect(mockDownloadTaskMutateAsync).toHaveBeenCalledWith({
          taskId: 'task-att-1',
          attachmentId: 'att-existing-1',
        });
      });

      // Delete existing chip
      fireEvent.click(
        screen.getByRole('button', { name: 'Xóa tệp ho-so-doi-tac.pdf' }),
      );
      await waitFor(() => {
        expect(mockDeleteTaskMutateAsync).toHaveBeenCalledWith({
          taskId: 'task-att-1',
          attachmentId: 'att-existing-1',
        });
      });

      // Select new report file and upload
      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      expect(fileInput).toBeTruthy();
      const newFile = new File(['PK'], 'bien-ban-lam-viec.docx', {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      fireEvent.change(fileInput, { target: { files: [newFile] } });
      expect(await screen.findByText('bien-ban-lam-viec.docx')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /tải tệp lên/i }));
      await waitFor(() => {
        expect(mockUploadTaskMutateAsync).toHaveBeenCalledWith({
          taskId: 'task-att-1',
          files: expect.arrayContaining([
            expect.objectContaining({ name: 'bien-ban-lam-viec.docx' }),
          ]),
        });
      });

      // Selecting COMPLETED while a file is staged submits it via multipart POST /tasks/:id/complete
      mockPost.mockResolvedValueOnce({
        data: { id: 'task-att-1', status: 'COMPLETED', attachments: [] },
        meta: {},
      });
      const completeFile = new File(['%PDF'], 'tong-ket.pdf', {
        type: 'application/pdf',
      });
      const freshInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      fireEvent.change(freshInput, { target: { files: [completeFile] } });
      expect(await screen.findByText('tong-ket.pdf')).toBeInTheDocument();

      const statusSelect = screen.getAllByRole('combobox')[1];
      fireEvent.mouseDown(statusSelect);
      fireEvent.click(await screen.findByText('Hoàn thành'));

      await waitFor(() => {
        expect(mockPost).toHaveBeenCalledWith(
          '/tasks/task-att-1/complete',
          expect.any(FormData),
          { timeout: ATTACHMENT_UPLOAD_LIMITS.multipartTimeoutMs },
        );
      });
    });
  });

  describe('KpiEvidenceDrawer inherited Task attachments', () => {
    it('displays inherited Task attachments inside TASK completion entries and downloads via KPI download endpoint', async () => {
      const kpi: KpiResultData = {
        target: {
          id: 'target-ta-1',
          organizationId: 'org-1',
          userId: 'sales-1',
          metricCode: 'DOI_TAC_TA',
          periodType: KpiPeriodType.MONTHLY,
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 5,
          source: KpiTargetSource.COMPANY_ASSIGNED,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
          metricMeta: {
            code: 'DOI_TAC_TA',
            name: 'ĐỐI TÁC TA',
            category: KpiMetricCategory.PARTNER_CUSTOMER,
            unitLabel: 'đối tác',
            valueFormat: KpiValueFormat.COUNT,
            calculationMode: KpiCalculationMode.TASK_DRIVEN,
            isSystem: false,
            isActive: true,
          },
        },
        actualValue: 1,
        achievementRate: 20,
        isLocked: false,
      };

      mockUseTargetEvidence.mockReturnValue({
        isLoading: false,
        isError: false,
        data: {
          data: {
            target: kpi.target,
            evidenceType: 'TASK_DRIVEN',
            items: [
              {
                kind: 'COMPLETION',
                id: 'log-from-task-1',
                completedAt: '2026-12-14T09:00:00Z',
                incrementBy: 1,
                note: 'Đã ký NDA với đối tác TA',
                source: 'TASK',
                taskId: 'task-att-1',
                taskTitle: 'Gặp đối tác TA miền Nam',
                contributedValue: 1,
                attachments: [
                  {
                    id: 'att-inherited-99',
                    entityType: 'TASK',
                    entityId: 'task-att-1',
                    originalName: 'hop-dong-ta.pdf',
                    mimeType: 'application/pdf',
                    fileSize: 204800,
                    uploadedBy: 'sales-1',
                    createdAt: '2026-12-14T08:00:00Z',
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
      mockDownloadKpiMutateAsync.mockResolvedValue({
        downloadUrl: '/api/files/download?token=kpi-task-tok',
      });

      renderWithQuery(
        <KpiEvidenceDrawer open kpi={kpi} onClose={jest.fn()} />,
      );

      const chip = await screen.findByRole('button', {
        name: /hop-dong-ta\.pdf/i,
      });
      fireEvent.click(chip);

      await waitFor(() => {
        expect(mockDownloadKpiMutateAsync).toHaveBeenCalledWith({
          targetId: 'target-ta-1',
          attachmentId: 'att-inherited-99',
        });
      });
    });
  });
});
