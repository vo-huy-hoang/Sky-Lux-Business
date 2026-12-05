import dayjs, { Dayjs } from 'dayjs';
import { DossierItem } from '@/types/dossier';
import {
  CalendarDay,
  CalendarViewMode,
  WeekEventSpan,
  WeekRow,
  resolveSegment,
} from './calendar-types';

export interface ScheduleStatusPresentation {
  code: 'APPROVED' | 'COMPLETED' | 'LOCKED' | 'OTHER';
  label: string;
  shortLabel: string;
  tooltipDescription: string;
  tooltipTextClass: string;
  badgeStyle: {
    backgroundColor: string;
    color: string;
    borderColor: string;
  };
}

export interface ProjectedWeekColumn {
  date: Dayjs;
  dayStr: string;
  dayNumber: number;
  isToday: boolean;
  dossiers: DossierItem[];
}

export interface CalendarScheduleProjectionResult {
  weekEventsMap: Map<number, { events: WeekEventSpan[]; maxLanes: number }>;
  unscheduledDossiers: DossierItem[];
}

/**
 * Normalizes a dossier startDate / endDate string to 'YYYY-MM-DD' without UTC shifting.
 */
export function normalizeDossierScheduleDate(
  value?: string | null,
): string | null {
  if (!value) return null;
  const trimmed = String(value).trim();
  const isoPrefixMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoPrefixMatch) {
    return isoPrefixMatch[1];
  }
  const parsed = dayjs(trimmed);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD') : null;
}

/**
 * Canonical fallback chain for displaying customer name on Executive Schedule cards/bars.
 */
export function getDossierCustomerDisplayName(
  dossier: Partial<DossierItem> & { customer?: { displayName?: string; name?: string } },
): string {
  return (
    dossier.customer?.displayName ||
    dossier.customer?.name ||
    dossier.customerName ||
    dossier.name ||
    'Khách hàng'
  );
}

const SCHEDULE_STATUS_CODES = ['APPROVED', 'COMPLETED', 'LOCKED'] as const;

export const SCHEDULE_STATUSES: string[] = [...SCHEDULE_STATUS_CODES];

const SCHEDULE_STATUS_META: Record<
  Exclude<ScheduleStatusPresentation['code'], 'OTHER'>,
  ScheduleStatusPresentation
> = {
  APPROVED: {
    code: 'APPROVED',
    label: 'Đã duyệt',
    shortLabel: 'Đã duyệt',
    tooltipDescription: 'Hồ sơ đã duyệt (APPROVED)',
    tooltipTextClass: 'text-[var(--color-info-soft)]',
    badgeStyle: {
      backgroundColor: 'var(--color-info-soft)',
      color: 'var(--color-info-strong)',
      borderColor: 'var(--color-info-border)',
    },
  },
  COMPLETED: {
    code: 'COMPLETED',
    label: 'Hoàn tất',
    shortLabel: 'Hoàn tất',
    tooltipDescription: 'Hồ sơ đã hoàn tất (COMPLETED)',
    tooltipTextClass: 'text-[var(--color-gold-soft)]',
    badgeStyle: {
      backgroundColor: 'var(--color-gold-soft)',
      color: 'var(--color-gold-strong)',
      borderColor: 'var(--color-gold)',
    },
  },
  LOCKED: {
    code: 'LOCKED',
    label: 'Đã khóa',
    shortLabel: 'Đã khóa',
    tooltipDescription: 'Hồ sơ đã khóa sổ (LOCKED)',
    tooltipTextClass: 'text-[var(--color-success-soft)]',
    badgeStyle: {
      backgroundColor: 'var(--color-primary-soft)',
      color: 'var(--color-primary-800)',
      borderColor: 'var(--color-primary-soft-2)',
    },
  },
};

export const SCHEDULE_STATUS_LABELS_TEXT = SCHEDULE_STATUS_CODES.map(
  (code) => SCHEDULE_STATUS_META[code].label,
).join(' / ');

/**
 * Semantic presentation metadata distinguishing APPROVED, COMPLETED, and LOCKED dossiers.
 */
export function getScheduleStatusMeta(
  status?: string | null,
): ScheduleStatusPresentation {
  const normalized = (status || '').toUpperCase();
  if (normalized in SCHEDULE_STATUS_META) {
    return SCHEDULE_STATUS_META[normalized as keyof typeof SCHEDULE_STATUS_META];
  }
  return {
    code: 'OTHER',
    label: status || 'Chưa rõ',
    shortLabel: status || 'Chưa rõ',
    tooltipDescription: `Trạng thái: ${status || 'Chưa rõ'}`,
    tooltipTextClass: 'text-[var(--color-text-soft)]',
    badgeStyle: {
      backgroundColor: 'var(--color-surface-muted)',
      color: 'var(--color-text-muted)',
      borderColor: 'var(--color-border)',
    },
  };
}

/**
 * Checks whether a dossier's [startDate, endDate || startDate] overlaps [rangeFrom, rangeTo].
 */
export function doesDossierOverlapRange(
  dossier: Partial<DossierItem>,
  rangeFrom: string,
  rangeTo: string,
): boolean {
  const startStr = normalizeDossierScheduleDate(dossier.startDate);
  if (!startStr) return false;
  const endStr = normalizeDossierScheduleDate(dossier.endDate) || startStr;
  return startStr <= rangeTo && endStr >= rangeFrom;
}

function compareDossiersForSchedule(a: DossierItem, b: DossierItem): number {
  const startA = normalizeDossierScheduleDate(a.startDate) || '';
  const startB = normalizeDossierScheduleDate(b.startDate) || '';
  if (startA !== startB) {
    return startA.localeCompare(startB);
  }
  const endA = normalizeDossierScheduleDate(a.endDate) || startA;
  const endB = normalizeDossierScheduleDate(b.endDate) || startB;
  const durA = dayjs(endA).diff(dayjs(startA), 'day');
  const durB = dayjs(endB).diff(dayjs(startB), 'day');
  if (durB !== durA) {
    return durB - durA;
  }
  return (a.code || a.id || '').localeCompare(b.code || b.id || '');
}

/**
 * Builds Monday-first calendar weeks matrix for Month view.
 */
export function buildMonthWeeksMatrix(
  currentDate: Dayjs,
  todayStr: string = dayjs().format('YYYY-MM-DD'),
): WeekRow[] {
  const startOfMonth = currentDate.startOf('month');
  const endOfMonth = currentDate.endOf('month');

  const startDayOfWeek = (startOfMonth.day() + 6) % 7;
  const calendarStart = startOfMonth.subtract(startDayOfWeek, 'day');

  const endDayOfWeek = (endOfMonth.day() + 6) % 7;
  const calendarEnd = endOfMonth.add(6 - endDayOfWeek, 'day');

  const totalDays = calendarEnd.diff(calendarStart, 'day') + 1;
  const weeks: WeekRow[] = [];

  for (let w = 0; w < totalDays / 7; w++) {
    const days: CalendarDay[] = [];
    const weekStart = calendarStart.add(w * 7, 'day');
    const weekEnd = weekStart.add(6, 'day');

    for (let d = 0; d < 7; d++) {
      const date = weekStart.add(d, 'day');
      days.push({
        date,
        isCurrentMonth: date.month() === currentDate.month(),
        isToday: date.format('YYYY-MM-DD') === todayStr,
        dayNumber: date.date(),
      });
    }

    weeks.push({
      days,
      startOfWeek: weekStart.startOf('day'),
      endOfWeek: weekEnd.endOf('day'),
    });
  }

  return weeks;
}

/**
 * Computes exact visible schedule date window [scheduleFrom, scheduleTo] for Month/Week/Day views.
 */
export function getCalendarVisibleRange(
  currentDate: Dayjs,
  viewMode: CalendarViewMode,
): { scheduleFrom: string; scheduleTo: string } {
  if (viewMode === 'MONTH') {
    const weeks = buildMonthWeeksMatrix(currentDate);
    return {
      scheduleFrom: weeks[0].startOfWeek.format('YYYY-MM-DD'),
      scheduleTo: weeks[weeks.length - 1].endOfWeek.format('YYYY-MM-DD'),
    };
  }
  if (viewMode === 'WEEK') {
    const startOfWeek = currentDate.subtract((currentDate.day() + 6) % 7, 'day');
    const endOfWeek = startOfWeek.add(6, 'day');
    return {
      scheduleFrom: startOfWeek.format('YYYY-MM-DD'),
      scheduleTo: endOfWeek.format('YYYY-MM-DD'),
    };
  }
  const dayStr = currentDate.format('YYYY-MM-DD');
  return { scheduleFrom: dayStr, scheduleTo: dayStr };
}

/**
 * Pure projection for Month multi-day spanning bars + extraction of unscheduled dossiers.
 */
export function projectCalendarSchedule(
  dossiers: DossierItem[],
  weeksMatrix: WeekRow[],
): CalendarScheduleProjectionResult {
  const unscheduledDossiers = dossiers.filter(
    (d) => !normalizeDossierScheduleDate(d.startDate),
  );
  const weekEventsMap = new Map<
    number,
    { events: WeekEventSpan[]; maxLanes: number }
  >();

  weeksMatrix.forEach((week, weekIndex) => {
    const weekStartStr = week.startOfWeek.format('YYYY-MM-DD');
    const weekEndStr = week.endOfWeek.format('YYYY-MM-DD');

    const activeInWeek = dossiers
      .filter((d) => doesDossierOverlapRange(d, weekStartStr, weekEndStr))
      .sort(compareDossiersForSchedule);

    const lanesOccupied: boolean[][] = [];
    const weekSpans: WeekEventSpan[] = [];

    activeInWeek.forEach((dossier) => {
      const startStr = normalizeDossierScheduleDate(dossier.startDate)!;
      const endStr = normalizeDossierScheduleDate(dossier.endDate) || startStr;
      const seg = resolveSegment(dossier);
      const eventStart = dayjs(startStr);
      const eventEnd = dayjs(endStr);

      let startIndex = 0;
      let isStartOfEvent = true;
      if (startStr < weekStartStr) {
        startIndex = 0;
        isStartOfEvent = false;
      } else {
        startIndex = (eventStart.day() + 6) % 7;
      }

      let endIndex = 6;
      let isEndOfEvent = true;
      if (endStr > weekEndStr) {
        endIndex = 6;
        isEndOfEvent = false;
      } else {
        endIndex = (eventEnd.day() + 6) % 7;
      }

      let assignedLane = 0;
      while (true) {
        if (!lanesOccupied[assignedLane]) {
          lanesOccupied[assignedLane] = [false, false, false, false, false, false, false];
        }
        let conflict = false;
        for (let col = startIndex; col <= endIndex; col++) {
          if (lanesOccupied[assignedLane][col]) {
            conflict = true;
            break;
          }
        }
        if (!conflict) {
          for (let col = startIndex; col <= endIndex; col++) {
            lanesOccupied[assignedLane][col] = true;
          }
          break;
        }
        assignedLane++;
      }

      weekSpans.push({
        dossier,
        segment: seg,
        customerName: getDossierCustomerDisplayName(dossier),
        startIndex,
        endIndex,
        span: endIndex - startIndex + 1,
        isStartOfEvent,
        isEndOfEvent,
        lane: assignedLane,
      });
    });

    weekEventsMap.set(weekIndex, {
      events: weekSpans,
      maxLanes: lanesOccupied.length,
    });
  });

  return { weekEventsMap, unscheduledDossiers };
}

/**
 * Pure projection for Week view (7 Monday-Sunday columns with overlapping dossiers).
 */
export function projectWeekSchedule(
  dossiers: DossierItem[],
  currentDate: Dayjs,
  todayStr: string = dayjs().format('YYYY-MM-DD'),
): ProjectedWeekColumn[] {
  const startOfWeek = currentDate.subtract((currentDate.day() + 6) % 7, 'day');

  return Array.from({ length: 7 }, (_, i) => {
    const date = startOfWeek.add(i, 'day');
    const dayStr = date.format('YYYY-MM-DD');
    const dayDossiers = dossiers
      .filter((d) => doesDossierOverlapRange(d, dayStr, dayStr))
      .sort(compareDossiersForSchedule);

    return {
      date,
      dayStr,
      dayNumber: date.date(),
      isToday: dayStr === todayStr,
      dossiers: dayDossiers,
    };
  });
}

/**
 * Pure projection for Day view (sorted overlapping dossiers for a single calendar day).
 */
export function projectDaySchedule(
  dossiers: DossierItem[],
  currentDate: Dayjs,
): DossierItem[] {
  const dayStr = currentDate.format('YYYY-MM-DD');
  return dossiers
    .filter((d) => doesDossierOverlapRange(d, dayStr, dayStr))
    .sort(compareDossiersForSchedule);
}
