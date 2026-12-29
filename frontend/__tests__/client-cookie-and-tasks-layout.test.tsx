import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClientCookieConsent } from '@/components/client/ClientCookieConsent';
import TasksPage from '@/app/main/tasks/page';
import { dossiersService } from '@/services/dossiers.service';

let mockIsOperator = false;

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

jest.mock('@/hooks/use-tasks', () => ({
  useTasksList: () => ({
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
  }),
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
  useAuthStore: (selector: (s: any) => any) =>
    selector({
      user: { id: 'ceo-1', fullName: 'CEO' },
      isOperator: () => mockIsOperator,
      isExecutiveAdmin: () => !mockIsOperator,
    }),
}));

describe('ClientCookieConsent responsive centering & TasksPage summary removal', () => {
  afterEach(() => {
    jest.useRealTimers();
    mockIsOperator = false;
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
    mockIsOperator = true;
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
    mockIsOperator = true;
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
});
