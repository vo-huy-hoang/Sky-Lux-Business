import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClientCookieConsent } from '@/components/client/ClientCookieConsent';
import TasksPage from '@/app/main/tasks/page';
import { dossiersService } from '@/services/dossiers.service';

let mockActorMode: 'CEO' | 'OPERATOR' | 'SALES' | 'SALES_NO_DOSSIER_PERM' = 'CEO';
let mockSalesUserId = 'sales-a';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('@/services/dossiers.service', () => ({
  dossiersService: {
    getDossiers: jest.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 100, total: 0, totalPages: 1 },
    }),
  },
}));

const mockUseTasksList = jest.fn((_params?: any) => ({
  tasks: [
    {
      id: 'task-1',
      title: 'Theo dõi hồ sơ tour',
      status: 'TODO',
      priority: 'HIGH',
      dueAt: new Date().toISOString(),
    },
  ],
  isLoading: false,
  isError: false,
  refetch: jest.fn(),
}));

jest.mock('@/hooks/use-tasks', () => ({
  useTasksList: (params?: any) => mockUseTasksList(params),
  useTaskDetail: () => ({
    task: null,
    isLoading: false,
    refetch: jest.fn(),
  }),
  useUpdateTaskStatus: () => ({ mutate: jest.fn(), isPending: false }),
  useCreateTask: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useUpdateChecklistItem: () => ({ mutate: jest.fn(), isPending: false }),
  useDeleteTask: () => ({ mutate: jest.fn(), isPending: false }),
  useUploadTaskAttachments: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDeleteTaskAttachment: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDownloadTaskAttachment: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

jest.mock('@/lib/stores/auth-store', () => ({
  useAuthStore: (selector: (s: any) => any) => {
    const isOperator = mockActorMode === 'OPERATOR';
    const isExecutiveAdmin = mockActorMode === 'CEO';
    const isSales =
      mockActorMode === 'SALES' || mockActorMode === 'SALES_NO_DOSSIER_PERM';

    const user =
      mockActorMode === 'CEO'
        ? { id: 'ceo-1', fullName: 'CEO', roles: ['CEO_ADMIN'], permissions: ['*'] }
        : mockActorMode === 'OPERATOR'
          ? {
              id: 'op-1',
              fullName: 'Operator',
              roles: ['OPERATOR'],
              permissions: ['task.manage', 'dossier.view.all'],
            }
          : mockActorMode === 'SALES'
            ? {
                id: mockSalesUserId,
                fullName: mockSalesUserId === 'sales-a' ? 'Sales Anh A' : 'Sales Anh B',
                roles: ['SALES'],
                permissions: ['task.manage', 'dossier.view.own'],
              }
            : {
                id: mockSalesUserId,
                fullName: 'Sales Restricted',
                roles: ['SALES'],
                permissions: ['task.manage'],
              };

    return selector({
      user,
      isOperator: () => isOperator,
      isExecutiveAdmin: () => isExecutiveAdmin,
      isSales: () => isSales,
    });
  },
}));

describe('ClientCookieConsent responsive centering & TasksPage summary removal', () => {
  afterEach(() => {
    jest.useRealTimers();
    mockActorMode = 'CEO';
    mockSalesUserId = 'sales-a';
    localStorage.clear();
  });

  it('centers ClientCookieConsent with inset-x-0 flex wrapper without double translate(-50%) clash', () => {
    jest.useFakeTimers();

    const { container } = render(<ClientCookieConsent />);
    act(() => {
      jest.advanceTimersByTime(1300);
    });

    const heading = screen.getByText('Chúng tôi quan tâm đến sự riêng tư của bạn');
    expect(heading).toBeInTheDocument();

    const outerOverlay = container.querySelector('.fixed.inset-x-0');
    expect(outerOverlay).toBeInTheDocument();
    expect(outerOverlay?.className).toContain('flex');
    expect(outerOverlay?.className).toContain('justify-center');
    expect(outerOverlay?.className).not.toContain('left-1/2');
    expect(outerOverlay?.className).not.toContain('-translate-x-1/2');

    const acceptBtn = screen.getByRole('button', { name: 'Tôi đồng ý' });
    expect(acceptBtn).toHaveAttribute('type', 'button');
    expect(acceptBtn.parentElement?.className).toContain('flex-wrap');

    const globalsCss = fs.readFileSync(
      path.resolve(__dirname, '../app/globals.css'),
      'utf8',
    );
    const keyframeMatch = globalsCss.match(
      /@keyframes\s+clientSlideUpCenter\s*\{[\s\S]*?\n\s*\}/,
    );
    expect(keyframeMatch?.[0]).toBeTruthy();
    expect(keyframeMatch?.[0]).not.toContain('-50%');
  });

  it('does not render the 4 TaskSummaryCards on TasksPage', () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <TasksPage />
      </QueryClientProvider>,
    );

    expect(screen.getByText('Lịch điều hành')).toBeInTheDocument();
    expect(screen.queryByText('Hôm nay')).not.toBeInTheDocument();
    expect(screen.queryByText('Quá hạn')).not.toBeInTheDocument();
    expect(screen.queryByText('Chờ xử lý')).not.toBeInTheDocument();
    expect(screen.queryByText('Hoàn thành tuần này')).not.toBeInTheDocument();
  });

  it('lets operators open the schedule and switch to the task board', () => {
    mockActorMode = 'OPERATOR';
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><TasksPage /></QueryClientProvider>);

    expect(screen.getByRole('button', { name: 'Lịch điều hành' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Month' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bảng Kanban' }));
    expect(screen.queryByRole('button', { name: 'Month' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lịch điều hành' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lịch điều hành' }));
    expect(screen.getByRole('button', { name: 'Month' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bảng Kanban' })).toBeInTheDocument();
  });

  it('loads dossier choices only when the create task form is opened', async () => {
    mockActorMode = 'OPERATOR';
    const getDossiers = jest.mocked(dossiersService.getDossiers);
    getDossiers.mockClear();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><TasksPage /></QueryClientProvider>);

    const choicesParams = { page: 1, limit: 100 };
    expect(getDossiers.mock.calls.some(([params]) =>
      JSON.stringify(params) === JSON.stringify(choicesParams),
    )).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Bảng Kanban' }));
    fireEvent.click(screen.getAllByText('Thêm công việc')[0]);
    await waitFor(() => expect(getDossiers).toHaveBeenCalledWith(
      choicesParams, expect.objectContaining({ signal: expect.any(AbortSignal) }),
    ));
  });

  it('opens Sales directly on personal "Lịch trình của tôi" strictly isolated by salesUserId with personal TaskSidePanel', async () => {
    mockActorMode = 'SALES';
    mockSalesUserId = 'sales-a';
    mockUseTasksList.mockClear();
    const getDossiers = jest.mocked(dossiersService.getDossiers);
    getDossiers.mockClear();

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <TasksPage />
      </QueryClientProvider>,
    );

    const scheduleBtn = screen.getByRole('button', { name: 'Lịch trình của tôi' });
    expect(scheduleBtn).toBeInTheDocument();
    expect(scheduleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Month' })).toBeInTheDocument();
    // Side panel renders personal reminders and dossier tasks alongside calendar
    expect(screen.getByText('Lịch nhắc việc')).toBeInTheDocument();
    expect(screen.getByText('Việc liên quan đến hồ sơ')).toBeInTheDocument();
    expect(mockUseTasksList).toHaveBeenCalledWith(
      expect.objectContaining({ assignedTo: 'sales-a' }),
    );

    await waitFor(() => {
      expect(getDossiers).toHaveBeenCalled();
    });
    for (const [params] of getDossiers.mock.calls) {
      expect(params).toEqual(
        expect.objectContaining({ salesUserId: 'sales-a' }),
      );
    }
    unmount();

    // Sales B gets strictly isolated sales-b queries
    mockSalesUserId = 'sales-b';
    getDossiers.mockClear();
    mockUseTasksList.mockClear();
    const qcB = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qcB}>
        <TasksPage />
      </QueryClientProvider>,
    );

    expect(mockUseTasksList).toHaveBeenCalledWith(
      expect.objectContaining({ assignedTo: 'sales-b' }),
    );
    await waitFor(() => {
      expect(getDossiers).toHaveBeenCalled();
    });
    for (const [params] of getDossiers.mock.calls) {
      expect(params).toEqual(
        expect.objectContaining({ salesUserId: 'sales-b' }),
      );
    }
  });

  it('hides schedule, falls back to Kanban, and skips dossier fetch in TaskCreateModal when Sales lacks dossier view permission', () => {
    mockActorMode = 'SALES_NO_DOSSIER_PERM';
    const getDossiers = jest.mocked(dossiersService.getDossiers);
    getDossiers.mockClear();

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <TasksPage />
      </QueryClientProvider>,
    );

    expect(
      screen.queryByRole('button', { name: 'Lịch trình của tôi' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Month' })).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByText('Thêm công việc')[0]);
    expect(getDossiers).not.toHaveBeenCalled();
  });
});
