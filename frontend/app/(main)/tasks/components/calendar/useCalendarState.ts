'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import dayjs, { Dayjs } from 'dayjs';
import { dossiersService } from '@/services/dossiers.service';
import { queryKeys } from '@/lib/query-keys';
import { DossierItem, QueryDossierParams } from '@/types/dossier';
import { CalendarViewMode, WeekRow } from './calendar-types';
import {
  buildMonthWeeksMatrix,
  getCalendarVisibleRange,
  projectCalendarSchedule,
  SCHEDULE_STATUSES,
} from './calendar-projection';

const PAGE_LIMIT = 100;
const MAX_PAGINATION_PAGES = 20;
const PARALLEL_PAGE_REQUESTS = 3;

export async function fetchAllMatchingDossiers(
  baseParams: QueryDossierParams,
  signal?: AbortSignal,
): Promise<DossierItem[]> {
  const firstPage = await dossiersService.getDossiers(
    { ...baseParams, page: 1, limit: PAGE_LIMIT },
    { signal },
  );
  const collected = [...(firstPage.data || [])];
  const totalPages = Math.min(
    firstPage.meta?.totalPages || 1,
    MAX_PAGINATION_PAGES,
  );

  // Keep pagination ordered while avoiding a full round trip per page.
  for (let page = 2; page <= totalPages; page += PARALLEL_PAGE_REQUESTS) {
    const pages = await Promise.all(
      Array.from({ length: Math.min(PARALLEL_PAGE_REQUESTS, totalPages - page + 1) }, (_, index) =>
        dossiersService.getDossiers(
          { ...baseParams, page: page + index, limit: PAGE_LIMIT },
          { signal },
        ),
      ),
    );
    pages.forEach((nextPage) => collected.push(...(nextPage.data || [])));
  }

  return collected;
}

export function useCalendarState() {
  const router = useRouter();
  const [currentDate, setCurrentDate] = useState<Dayjs>(() => dayjs());
  const [viewMode, setViewMode] = useState<CalendarViewMode>('MONTH');

  const visibleRange = useMemo(
    () => getCalendarVisibleRange(currentDate, viewMode),
    [currentDate, viewMode],
  );

  const scheduleQueryParams: QueryDossierParams = useMemo(
    () => ({
      statuses: SCHEDULE_STATUSES,
      scheduleFrom: visibleRange.scheduleFrom,
      scheduleTo: visibleRange.scheduleTo,
    }),
    [visibleRange],
  );

  const unscheduledQueryParams: QueryDossierParams = useMemo(
    () => ({
      statuses: SCHEDULE_STATUSES,
      unscheduledOnly: true,
    }),
    [],
  );

  // Fetch all APPROVED + COMPLETED + LOCKED dossiers overlapping the active calendar window
  const {
    data: scheduledDossiersData,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.dossiers.list(scheduleQueryParams),
    queryFn: ({ signal }) => fetchAllMatchingDossiers(scheduleQueryParams, signal),
  });

  // Fetch APPROVED + COMPLETED + LOCKED dossiers missing startDate so executives can spot and fix them
  const {
    data: unscheduledDossiersData,
    isLoading: isUnscheduledLoading,
    refetch: refetchUnscheduled,
  } = useQuery({
    queryKey: queryKeys.dossiers.list(unscheduledQueryParams),
    queryFn: ({ signal }) =>
      fetchAllMatchingDossiers(unscheduledQueryParams, signal),
  });

  const scheduleDossiers: DossierItem[] = useMemo(
    () => scheduledDossiersData || [],
    [scheduledDossiersData],
  );

  const handlePrev = () => {
    if (viewMode === 'MONTH') {
      setCurrentDate((prev) => prev.subtract(1, 'month'));
    } else if (viewMode === 'WEEK') {
      setCurrentDate((prev) => prev.subtract(1, 'week'));
    } else {
      setCurrentDate((prev) => prev.subtract(1, 'day'));
    }
  };

  const handleNext = () => {
    if (viewMode === 'MONTH') {
      setCurrentDate((prev) => prev.add(1, 'month'));
    } else if (viewMode === 'WEEK') {
      setCurrentDate((prev) => prev.add(1, 'week'));
    } else {
      setCurrentDate((prev) => prev.add(1, 'day'));
    }
  };

  const handleToday = () => {
    setCurrentDate(dayjs());
  };

  const handleOpenDossier = (dossierId: string) => {
    router.push(`/dossiers/${dossierId}`);
  };

  const headerTitle = useMemo(() => {
    if (viewMode === 'MONTH') {
      return currentDate.format('MMMM YYYY');
    }
    if (viewMode === 'WEEK') {
      const startOfWeek = currentDate.subtract((currentDate.day() + 6) % 7, 'day');
      const endOfWeek = startOfWeek.add(6, 'day');
      return `${startOfWeek.format('DD/MM')} - ${endOfWeek.format('DD/MM/YYYY')}`;
    }
    return currentDate.format('DD MMMM YYYY');
  }, [currentDate, viewMode]);

  const weeksMatrix: WeekRow[] = useMemo(
    () => buildMonthWeeksMatrix(currentDate),
    [currentDate],
  );

  const { weekEventsMap, unscheduledDossiers: inlineUnscheduled } = useMemo(
    () => projectCalendarSchedule(scheduleDossiers, weeksMatrix),
    [weeksMatrix, scheduleDossiers],
  );

  const unscheduledDossiers = useMemo(() => {
    const merged = new Map<string, DossierItem>();
    (unscheduledDossiersData || []).forEach((d) => merged.set(d.id, d));
    inlineUnscheduled.forEach((d) => merged.set(d.id, d));
    return Array.from(merged.values());
  }, [unscheduledDossiersData, inlineUnscheduled]);

  const handleRefetch = () => {
    void refetch();
    void refetchUnscheduled();
  };

  return {
    currentDate,
    setCurrentDate,
    viewMode,
    setViewMode,
    isLoading,
    isUnscheduledLoading,
    isError,
    refetch: handleRefetch,
    scheduleDossiers,
    unscheduledDossiers,
    visibleRange,
    handlePrev,
    handleNext,
    handleToday,
    headerTitle,
    weeksMatrix,
    weekEventsMap,
    handleOpenDossier,
  };
}
