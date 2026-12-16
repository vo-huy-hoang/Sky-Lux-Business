import React from 'react';
import { App } from 'antd';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  KpiCalculationMode,
  KpiMetricCategory,
  KpiPeriodType,
  KpiTargetSource,
  KpiValueFormat,
} from '@/types/kpi';

const mockCreateTask = jest.fn();
const mockUpdateTask = jest.fn();
const mockCompleteTask = jest.fn();
const mockUseTaskDetail = jest.fn();

jest.mock('@/services/tasks.service', () => ({
  tasksService: {
    createTask: (...args: any[]) => mockCreateTask(...args),
    updateTask: (...args: any[]) => mockUpdateTask(...args),
    completeTask: (...args: any[]) => mockCompleteTask(...args),
    getChecklist: jest.fn().mockResolvedValue([]),
    addChecklistItem: jest.fn(),
    updateChecklistItem: jest.fn(),
  },
}));

jest.mock('@/hooks/use-tasks', () => ({
  useTaskDetail: (...args: any[]) => mockUseTaskDetail(...args),
  useTasksList: () => ({ tasks: [], isLoading: false }),
  useUploadTaskAttachments: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDeleteTaskAttachment: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDownloadTaskAttachment: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

jest.mock('@/hooks/use-kpis', () => ({
  useKpiMe: () => ({
    data: {
      data: [
        {
          target: {
            id: 'kpi-target-task-1',
            organizationId: 'org-1',
            userId: 'sales-1',
            metricCode: 'DATA_KHACH_HANG',
            periodType: KpiPeriodType.MONTHLY,
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            targetValue: 5,
            source: KpiTargetSource.COMPANY_ASSIGNED,
            createdAt: '2026-12-01T00:00:00Z',
            updatedAt: '2026-12-01T00:00:00Z',
            metricMeta: {
              code: 'DATA_KHACH_HANG',
              name: 'DATA KHÁCH HÀNG',
              category: KpiMetricCategory.PARTNER_CUSTOMER,
              unitLabel: 'khách',
              valueFormat: KpiValueFormat.COUNT,
              calculationMode: KpiCalculationMode.TASK_DRIVEN,
              isSystem: false,
              isActive: true,
            },
          },
          actualValue: 1,
          achievementRate: 20,
          isLocked: false,
        },
      ],
    },
    isLoading: false,
  }),
  useAllKpis: () => ({ data: { data: [] }, isLoading: false }),
}));

jest.mock('@/lib/stores/auth-store', () => ({
  useAuthStore: (selector: (s: any) => any) =>
    selector({
      user: {
        id: 'sales-1',
        fullName: 'Phan Thị Thu',
        roles: ['SALES'],
        permissions: ['task.manage', 'kpi.view'],
      },
      isExecutiveAdmin: () => false,
    }),
}));

import TaskCreateModal from '@/app/(main)/tasks/components/TaskCreateModal';
import TaskDetailDrawer from '@/app/(main)/tasks/components/TaskDetailDrawer';

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <App>{ui}</App>
    </QueryClientProvider>,
  );
}

describe('Ticket 06: Task kpiTargetId selection & unified completion routing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('allows selecting kpiTargetId when creating a task', async () => {
    mockCreateTask.mockResolvedValue({ id: 'task-new-1', status: 'TODO' });
    renderWithQuery(
      <TaskCreateModal
        open
        createStatus="TODO"
        onClose={jest.fn()}
        dossiers={[]}
      />,
    );

    const titleInput = screen.getByPlaceholderText(/ví dụ: theo dõi đặt dịch vụ/i);
    fireEvent.change(titleInput, { target: { value: 'Thu thập 5 khách DN' } });

    const kpiSelect = screen.getByRole('combobox', { name: /chỉ tiêu kpi liên kết/i });
    fireEvent.mouseDown(kpiSelect);
    fireEvent.click(await screen.findByText(/DATA KHÁCH HÀNG/i));

    fireEvent.click(screen.getByRole('button', { name: /tạo công việc/i }));

    await waitFor(() => {
      expect(mockCreateTask).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Thu thập 5 khách DN',
          kpiTargetId: 'kpi-target-task-1',
        }),
      );
    });
  });

  it('displays linked KPI badge in TaskDetailDrawer and routes COMPLETED status through tasksService.completeTask', async () => {
    mockUseTaskDetail.mockReturnValue({
      data: {
        id: 'task-linked-1',
        title: 'Gặp gỡ khách hàng sự kiện',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
        progressPercent: 50,
        kpiTargetId: 'kpi-target-task-1',
        kpiTarget: {
          id: 'kpi-target-task-1',
          metricCode: 'DATA_KHACH_HANG',
          metricName: 'DATA KHÁCH HÀNG',
          periodType: 'MONTHLY',
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          targetValue: 5,
        },
      },
      isLoading: false,
    });
    mockCompleteTask.mockResolvedValue({
      id: 'task-linked-1',
      status: 'COMPLETED',
    });

    renderWithQuery(
      <TaskDetailDrawer taskId="task-linked-1" onClose={jest.fn()} />,
    );

    expect(screen.getByText('KPI liên kết')).toBeInTheDocument();
    expect(screen.getByText('DATA KHÁCH HÀNG')).toBeInTheDocument();

    const statusSelect = screen.getAllByRole('combobox')[1];
    fireEvent.mouseDown(statusSelect);
    fireEvent.click(await screen.findByText('Hoàn thành'));

    await waitFor(() => {
      expect(mockCompleteTask).toHaveBeenCalledWith('task-linked-1');
    });
    expect(mockUpdateTask).not.toHaveBeenCalled();
  });
});
