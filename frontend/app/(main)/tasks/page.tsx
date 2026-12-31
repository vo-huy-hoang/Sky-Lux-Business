'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Alert, Button, Spin } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { dossiersService } from '@/services/dossiers.service';
import { getDisplayCode } from '@/lib/display-code';
import { queryKeys } from '@/lib/query-keys';
import {
  canViewDossiers,
  resolveTaskScheduleAccess,
} from '@/lib/authorization-policy';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useDebounce } from '@/hooks/use-debounce';
import { useTasksList } from '@/hooks/use-tasks';
import { TaskPriority, TaskStatus } from '@/types/task';

import {
  TimeRange,
  isSameDay,
  isInLastSevenDays,
} from './helpers';
import TaskFilterBar from './components/TaskFilterBar';
import TaskBoard from './components/TaskBoard';
import TaskSidePanel from './components/TaskSidePanel';
import CeoCalendarView from './components/CeoCalendarView';
import {
  CalendarOutlined,
  AppstoreOutlined,
} from '@ant-design/icons';

const TaskOverlayLoading = () => (
  <div role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-black/10">
    <Spin description="Đang mở công việc..." />
  </div>
);
const TaskDetailDrawer = dynamic(() => import('./components/TaskDetailDrawer'), {
  ssr: false,
  loading: TaskOverlayLoading,
});
const TaskCreateModal = dynamic(() => import('./components/TaskCreateModal'), {
  ssr: false,
  loading: TaskOverlayLoading,
});

export default function TasksPage() {
  const currentUser = useAuthStore((state) => state.user);
  const currentUserId = currentUser?.id;
  const isOperator = useAuthStore((state) =>
    typeof state.isOperator === 'function' ? state.isOperator() : false,
  );
  const isCeoAdmin = useAuthStore((state) =>
    typeof state.isExecutiveAdmin === 'function'
      ? state.isExecutiveAdmin()
      : false,
  );
  const isSales = useAuthStore((state) =>
    typeof state.isSales === 'function' ? state.isSales() : false,
  );

  const actorSubject = {
    roles: currentUser?.roles,
    permissions: currentUser?.permissions,
    isOperator,
    isCeoAdmin,
    isSales,
  };
  const isPersonalTasks = !isOperator && !isCeoAdmin;
  const scheduleAccess = resolveTaskScheduleAccess(actorSubject);
  const canViewSchedule = scheduleAccess.canViewSchedule;
  const isOwnSalesSchedule = scheduleAccess.scope === 'OWN_SALES';
  const canFetchDossierChoices = canViewDossiers(actorSubject) || isOperator;
  const [scheduleView, setScheduleView] = useState<'CALENDAR' | 'BOARD'>('CALENDAR');

  const [timeRange, setTimeRange] = useState<TimeRange>('ALL');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 350);
  const [priority, setPriority] = useState<TaskPriority | undefined>();
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [hasOpenedCreate, setHasOpenedCreate] = useState(false);
  const [createStatus, setCreateStatus] = useState<TaskStatus>('TODO');

  const taskQuery = useMemo(
    () => ({
      page: 1,
      limit: 100,
      ...(isPersonalTasks && currentUserId
        ? { assignedTo: currentUserId }
        : {}),
    }),
    [currentUserId, isPersonalTasks],
  );

  // Fetch tasks via Deep Hook (API-TASKS-001)
  const {
    tasks: allTasks,
    isLoading,
    isError,
    refetch,
  } = useTasksList(taskQuery);

  // Fetch dossiers for association in create modal only when actor can view dossiers
  const { data: dossiersData, isLoading: isLoadingDossiers } = useQuery({
    queryKey: queryKeys.dossiers.list({ page: 1, limit: 100 }),
    queryFn: ({ signal }) =>
      dossiersService.getDossiers({ page: 1, limit: 100 }, { signal }),
    enabled: createOpen && canFetchDossierChoices,
  });

  // Filter tasks based on debounced search, priority and time range
  const visibleTasks = useMemo(() => {
    const normalizedSearch = debouncedSearch.trim().toLocaleLowerCase('vi-VN');
    return allTasks.filter((task) => {
      if (priority && task.priority !== priority) return false;
      if (normalizedSearch) {
        const haystack = `${task.title} ${task.description || ''} ${
          getDisplayCode(task.dossier) || ''
        } ${task.dossier?.code || ''} ${task.dossier?.customer?.displayName || ''}`.toLocaleLowerCase('vi-VN');
        if (!haystack.includes(normalizedSearch)) return false;
      }
      if (timeRange === 'TODAY') return isSameDay(task.dueAt);
      if (timeRange === 'WEEK') return isInLastSevenDays(task.dueAt);
      return true;
    });
  }, [allTasks, priority, debouncedSearch, timeRange]);

  // Reminder and dossier task subsets for side panel
  const reminderTasks = useMemo(
    () =>
      allTasks
        .filter(
          (task) =>
            task.dueAt &&
            task.status !== 'COMPLETED' &&
            task.status !== 'CANCELLED',
        )
        .sort(
          (a, b) =>
            new Date(a.dueAt!).getTime() - new Date(b.dueAt!).getTime(),
        )
        .slice(0, 5),
    [allTasks],
  );

  const dossierTasks = useMemo(
    () => allTasks.filter((task) => task.dossierId).slice(0, 5),
    [allTasks],
  );

  const openCreate = (status: TaskStatus) => {
    setCreateStatus(status);
    setHasOpenedCreate(true);
    setCreateOpen(true);
  };

  if (isError) {
    return (
      <Alert
        type="error"
        showIcon
        title="Không thể tải danh sách công việc"
        description="Vui lòng kiểm tra kết nối API rồi thử lại."
        action={<Button onClick={() => refetch()}>Tải lại</Button>}
      />
    );
  }

  return (
    <div
      className={`skylux-tasks-page space-y-5 pb-3 ${
        isOperator ? 'op-page' : ''
      }`}
    >
      {canViewSchedule && (
        <div className="flex justify-end">
          <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-1 shadow-2xs">
            <button
              type="button"
              aria-pressed={scheduleView === 'CALENDAR'}
              onClick={() => setScheduleView('CALENDAR')}
              className={`flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-700)] ${
                scheduleView === 'CALENDAR'
                  ? 'bg-[var(--color-primary-700)] text-white shadow-xs'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
              }`}
            >
              <CalendarOutlined aria-hidden />{' '}
              {isOwnSalesSchedule ? 'Lịch trình của tôi' : 'Lịch điều hành'}
            </button>
            <button
              type="button"
              aria-pressed={scheduleView === 'BOARD'}
              onClick={() => setScheduleView('BOARD')}
              className={`flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-700)] ${
                scheduleView === 'BOARD'
                  ? 'bg-[var(--color-primary-700)] text-white shadow-xs'
                  : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
              }`}
            >
              <AppstoreOutlined aria-hidden /> Bảng Kanban
            </button>
          </div>
        </div>
      )}

      {canViewSchedule && scheduleView === 'CALENDAR' ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">
            <CeoCalendarView
              scope={scheduleAccess.scope ?? 'COMPANY'}
              salesUserId={isOwnSalesSchedule ? currentUserId : undefined}
            />
          </div>
          <div className="min-w-0">
            <TaskSidePanel
              reminderTasks={reminderTasks}
              dossierTasks={dossierTasks}
              isLoading={isLoading}
              onOpenTask={setSelectedTaskId}
              className="block w-full"
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]">
          <div className="space-y-4">
            <TaskFilterBar
              timeRange={timeRange}
              onTimeRangeChange={setTimeRange}
              search={search}
              onSearchChange={setSearch}
              priority={priority}
              onPriorityChange={setPriority}
              onReload={() => refetch()}
            />

            <TaskBoard
              visibleTasks={visibleTasks}
              isOperator={isOperator}
              isLoading={isLoading}
              onOpenTask={setSelectedTaskId}
              onCreateTask={openCreate}
            />
          </div>

          <TaskSidePanel
            reminderTasks={reminderTasks}
            dossierTasks={dossierTasks}
            isLoading={isLoading}
            onOpenTask={setSelectedTaskId}
          />
        </div>
      )}

      {selectedTaskId && (
        <TaskDetailDrawer taskId={selectedTaskId} onClose={() => setSelectedTaskId(null)} />
      )}
      {hasOpenedCreate && (
        <TaskCreateModal
          open={createOpen}
          createStatus={createStatus}
          onClose={() => setCreateOpen(false)}
          dossiers={dossiersData?.data || []}
          isLoadingDossiers={isLoadingDossiers}
        />
      )}
    </div>
  );
}
