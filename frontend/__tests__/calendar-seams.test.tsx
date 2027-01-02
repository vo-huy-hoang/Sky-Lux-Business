import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import dayjs from 'dayjs';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  resolveSegment,
  SEGMENT_CONFIGS,
  WEEKDAYS,
  WeekRow,
  WeekEventSpan,
} from '@/app/main/tasks/components/calendar/calendar-types';
import {
  buildMonthWeeksMatrix,
  doesDossierOverlapRange,
  getCalendarVisibleRange,
  getScheduleStatusMeta,
  projectCalendarSchedule,
  projectDaySchedule,
  projectWeekSchedule,
  SCHEDULE_STATUSES,
  SCHEDULE_STATUS_LABELS_TEXT,
} from '@/app/main/tasks/components/calendar/calendar-projection';
import CeoCalendarView from '@/app/main/tasks/components/CeoCalendarView';
import CalendarHeaderToolbar from '@/app/main/tasks/components/calendar/CalendarHeaderToolbar';
import CalendarLegendBar from '@/app/main/tasks/components/calendar/CalendarLegendBar';
import CalendarMonthGrid from '@/app/main/tasks/components/calendar/CalendarMonthGrid';
import CalendarWeekGrid from '@/app/main/tasks/components/calendar/CalendarWeekGrid';
import CalendarDayGrid from '@/app/main/tasks/components/calendar/CalendarDayGrid';
import { DossierItem } from '@/types/dossier';
import { dossiersService } from '@/services/dossiers.service';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@/services/dossiers.service', () => ({
  dossiersService: {
    getDossiers: jest.fn(),
  },
}));

describe('Calendar Architecture Seams', () => {
  describe('calendar-types: resolveSegment', () => {
    it('resolves XE_CHO_THUE when businessLine or name contains car/rental keywords', () => {
      const dossier: any = {
        name: 'Dịch vụ thuê xe 16 chỗ',
        businessLineName: 'Xe vận chuyển',
        route: 'Hà Nội - Nội Bài',
      };
      expect(resolveSegment(dossier)).toEqual(SEGMENT_CONFIGS.XE_CHO_THUE);
    });

    it('resolves VE_LE when name contains visa or ticket keywords', () => {
      const dossier: any = {
        name: 'Làm visa đi Nhật',
        businessLineName: 'Vé máy bay',
      };
      expect(resolveSegment(dossier)).toEqual(SEGMENT_CONFIGS.VE_LE);
    });

    it('resolves SU_KIEN when name contains event or hội nghị keywords', () => {
      const dossier: any = {
        name: 'Hội nghị khách hàng cuối năm',
        businessLineName: 'Mice & Events',
      };
      expect(resolveSegment(dossier)).toEqual(SEGMENT_CONFIGS.SU_KIEN);
    });

    it('defaults to TOUR for standard travel itineraries', () => {
      const dossier: any = {
        name: 'Hành trình di sản miền Trung',
        businessLineName: 'Du lịch trọn gói',
      };
      expect(resolveSegment(dossier)).toEqual(SEGMENT_CONFIGS.TOUR);
    });
  });

  describe('CalendarHeaderToolbar', () => {
    it('renders headerTitle and triggers navigation & viewMode callbacks', () => {
      const onPrev = jest.fn();
      const onNext = jest.fn();
      const onToday = jest.fn();
      const onChangeViewMode = jest.fn();

      render(
        <CalendarHeaderToolbar
          headerTitle="Tháng 10 2026"
          viewMode="MONTH"
          onPrev={onPrev}
          onNext={onNext}
          onToday={onToday}
          onChangeViewMode={onChangeViewMode}
        />,
      );

      expect(screen.getByText('Tháng 10 2026')).toBeInTheDocument();

      fireEvent.click(screen.getByText('Today'));
      expect(onToday).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByLabelText('Thời gian trước'));
      expect(onPrev).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByLabelText('Thời gian sau'));
      expect(onNext).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByText('Week'));
      expect(onChangeViewMode).toHaveBeenCalledWith('WEEK');

      fireEvent.click(screen.getByText('Day'));
      expect(onChangeViewMode).toHaveBeenCalledWith('DAY');
    });
  });

  describe('CalendarLegendBar', () => {
    it('renders all 4 business segment labels without status badges or API note', () => {
      render(<CalendarLegendBar />);

      expect(screen.getByText('Mảng kinh doanh:')).toBeInTheDocument();
      expect(screen.getByText('TOUR')).toBeInTheDocument();
      expect(screen.getByText('XE CHO THUÊ')).toBeInTheDocument();
      expect(screen.getByText('VÉ LẺ')).toBeInTheDocument();
      expect(screen.getByText('SỰ KIỆN')).toBeInTheDocument();
      expect(screen.queryByText('Hoàn tất')).not.toBeInTheDocument();
      expect(screen.queryByText('Đã khóa')).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Dữ liệu thời gian thực từ API/i),
      ).not.toBeInTheDocument();
    });
  });

  describe('CalendarMonthGrid', () => {
    it('renders weekdays and event bars, triggering onOpenDossier', () => {
      const onOpenDossier = jest.fn();
      const dummyDate = dayjs('2026-10-01');

      const weeksMatrix: WeekRow[] = [
        {
          startOfWeek: dummyDate,
          endOfWeek: dummyDate.add(6, 'day'),
          days: Array.from({ length: 7 }, (_, i) => ({
            date: dummyDate.add(i, 'day'),
            isCurrentMonth: true,
            isToday: i === 0,
            dayNumber: i + 1,
          })),
        },
      ];

      const dummyDossier: any = {
        id: 'dossier-xyz',
        code: 'DS-XYZ',
        name: 'Hồ sơ thử nghiệm',
        startDate: '2026-10-01',
        endDate: '2026-10-05',
      };

      const eventSpan: WeekEventSpan = {
        dossier: dummyDossier,
        segment: SEGMENT_CONFIGS.TOUR,
        customerName: 'Tập Đoàn Vingroup',
        startIndex: 0,
        endIndex: 4,
        span: 5,
        isStartOfEvent: true,
        isEndOfEvent: true,
        lane: 0,
      };

      const weekEventsMap = new Map<
        number,
        { events: WeekEventSpan[]; maxLanes: number }
      >();
      weekEventsMap.set(0, { events: [eventSpan], maxLanes: 1 });

      render(
        <CalendarMonthGrid
          weeksMatrix={weeksMatrix}
          weekEventsMap={weekEventsMap}
          onOpenDossier={onOpenDossier}
        />,
      );

      // Verify weekdays
      WEEKDAYS.forEach((w) => {
        expect(screen.getByText(w)).toBeInTheDocument();
      });

      // Verify event bar
      const eventBar = screen.getByText('Tập Đoàn Vingroup');
      expect(eventBar).toBeInTheDocument();

      fireEvent.click(eventBar);
      expect(onOpenDossier).toHaveBeenCalledWith('dossier-xyz');
    });
  });

  describe('CalendarWeekGrid', () => {
    it('renders 7 day columns and handles empty state vs active dossier', () => {
      const onOpenDossier = jest.fn();
      const currentDate = dayjs('2026-10-05');
      const dossiers: DossierItem[] = [
        {
          id: 'dos-1',
          code: 'D1',
          name: 'Tour Hà Giang',
          status: 'LOCKED',
          startDate: '2026-10-05',
          endDate: '2026-10-07',
          customer: { displayName: 'Khách VIP' },
        } as any,
      ];

      render(
        <CalendarWeekGrid
          currentDate={currentDate}
          dossiers={dossiers}
          onOpenDossier={onOpenDossier}
        />,
      );

      const vipElements = screen.getAllByText('Khách VIP');
      expect(vipElements.length).toBe(3);
      expect(screen.getAllByText('Không có lịch').length).toBeGreaterThan(0);

      fireEvent.click(vipElements[0]);
      expect(onOpenDossier).toHaveBeenCalledWith('dos-1');
    });
  });

  describe('CalendarDayGrid', () => {
    it('renders Empty state when there are no active dossiers on that day', () => {
      render(
        <CalendarDayGrid
          currentDate={dayjs('2026-10-05')}
          dossiers={[]}
          onOpenDossier={jest.fn()}
        />,
      );

      expect(
        screen.getByText(/Không có hồ sơ nào chạy trong ngày/i),
      ).toBeInTheDocument();
    });

    it('renders dossier cards with customer name and lock status when active', () => {
      const onOpenDossier = jest.fn();
      const dossiers: DossierItem[] = [
        {
          id: 'dos-2',
          code: 'DS-2026',
          name: 'Tour Phú Quốc 3N2D',
          status: 'LOCKED',
          startDate: '2026-10-05',
          endDate: '2026-10-07',
          customer: { displayName: 'Chị Lan' },
        } as any,
      ];

      render(
        <CalendarDayGrid
          currentDate={dayjs('2026-10-05')}
          dossiers={dossiers}
          onOpenDossier={onOpenDossier}
        />,
      );

      expect(screen.getByText('Chị Lan')).toBeInTheDocument();
      expect(screen.getByText('DS-2026')).toBeInTheDocument();
      expect(screen.getByText('Tour Phú Quốc 3N2D')).toBeInTheDocument();
      expect(screen.getByText(/Đã khóa/i)).toBeInTheDocument();

      fireEvent.click(screen.getByText('Chị Lan'));
      expect(onOpenDossier).toHaveBeenCalledWith('dos-2');
    });

    it('distinguishes APPROVED (Đã duyệt), COMPLETED (Hoàn tất), and LOCKED (Đã khóa) status badges cleanly', () => {
      const mixedDossiers: DossierItem[] = [
        {
          id: 'dos-appr',
          code: 'DS-APPR',
          name: 'Tour Phú Quốc Đã Duyệt',
          status: 'APPROVED',
          startDate: '2026-10-05',
          endDate: '2026-10-06',
          customer: { displayName: 'Khách Đã Duyệt' },
        } as any,
        {
          id: 'dos-comp',
          code: 'DS-COMP',
          name: 'Tour Đà Nẵng Hoàn Tất',
          status: 'COMPLETED',
          startDate: '2026-10-05',
          endDate: '2026-10-07',
          customer: { displayName: 'Khách Hoàn Tất' },
        } as any,
        {
          id: 'dos-lock',
          code: 'DS-LOCK',
          name: 'Tour SaPa Đã Khóa',
          status: 'LOCKED',
          startDate: '2026-10-05',
          endDate: '2026-10-06',
          customer: { displayName: 'Khách Đã Khóa' },
        } as any,
      ];

      render(
        <CalendarDayGrid
          currentDate={dayjs('2026-10-05')}
          dossiers={mixedDossiers}
          onOpenDossier={jest.fn()}
        />,
      );

      expect(screen.getByText('Đã duyệt')).toBeInTheDocument();
      expect(screen.getByText('Hoàn tất')).toBeInTheDocument();
      expect(screen.getByText('Đã khóa')).toBeInTheDocument();
    });
  });

  describe('calendar-projection pure module', () => {
    it('projects overlapping APPROVED, COMPLETED and LOCKED dossiers across Month/Week/Day views and isolates unscheduled records', () => {
      const decDate = dayjs('2026-12-10');
      const weeks = buildMonthWeeksMatrix(decDate, '2026-12-10');
      const visibleRange = getCalendarVisibleRange(decDate, 'MONTH');

      expect(visibleRange.scheduleFrom).toBe('2026-11-30');
      expect(visibleRange.scheduleTo).toBe('2027-01-03');

      const dossiers: DossierItem[] = [
        {
          id: 'dos-approved',
          code: 'HS-APPR',
          name: 'Tour Đã Duyệt Tháng 12',
          status: 'APPROVED',
          startDate: '2026-12-09',
          endDate: '2026-12-11',
          customer: { displayName: 'Công Ty D' },
        } as any,
        {
          id: 'dos-completed',
          code: 'HS-COMP',
          name: 'Tour Hoàn Tất Tháng 12',
          status: 'COMPLETED',
          startDate: '2026-12-08',
          endDate: '2026-12-12',
          customer: { displayName: 'Công Ty A' },
        } as any,
        {
          id: 'dos-locked',
          code: 'HS-LOCK',
          name: 'Tour Đã Khóa Vắt Qua Ngày',
          status: 'LOCKED',
          startDate: '2026-12-10',
          endDate: '2026-12-14',
          customerName: 'Công Ty B',
        } as any,
        {
          id: 'dos-unscheduled',
          code: 'HS-NODATE',
          name: 'Tour Chưa Có Ngày',
          status: 'APPROVED',
          startDate: undefined,
          customerName: 'Công Ty C',
        } as any,
      ];

      expect(doesDossierOverlapRange(dossiers[0], '2026-12-10', '2026-12-10')).toBe(true);
      expect(doesDossierOverlapRange(dossiers[3], '2026-12-01', '2026-12-31')).toBe(false);

      const projection = projectCalendarSchedule(dossiers, weeks);
      expect(projection.unscheduledDossiers.map((d) => d.id)).toEqual(['dos-unscheduled']);

      const dec10Day = projectDaySchedule(dossiers, decDate);
      expect(dec10Day.map((d) => d.id)).toEqual(['dos-completed', 'dos-approved', 'dos-locked']);

      const weekCols = projectWeekSchedule(dossiers, decDate, '2026-12-10');
      expect(weekCols).toHaveLength(7);
      const thursdayCol = weekCols.find((c) => c.dayStr === '2026-12-10');
      expect(thursdayCol?.dossiers.map((d) => d.id)).toEqual([
        'dos-completed',
        'dos-approved',
        'dos-locked',
      ]);

      expect(SCHEDULE_STATUSES).toEqual(['APPROVED', 'COMPLETED', 'LOCKED']);
      expect(SCHEDULE_STATUS_LABELS_TEXT).toBe('Đã duyệt / Hoàn tất / Đã khóa');
      expect(getScheduleStatusMeta('APPROVED').tooltipTextClass).toBe(
        'text-[var(--color-info-soft)]',
      );
      expect(getScheduleStatusMeta('COMPLETED').tooltipTextClass).toBe(
        'text-[var(--color-gold-soft)]',
      );
      expect(getScheduleStatusMeta('LOCKED').tooltipTextClass).toBe(
        'text-[var(--color-success-soft)]',
      );
      expect(getScheduleStatusMeta('UNKNOWN').tooltipTextClass).toBe(
        'text-[var(--color-text-soft)]',
      );
    });
  });

  describe('CeoCalendarView Executive Schedule Integration', () => {
    it('fetches paginated APPROVED, COMPLETED & LOCKED dossiers for the visible window and surfaces unscheduled warning banner with direct links', async () => {
      const qc = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      const todayStr = dayjs().format('YYYY-MM-DD');

      (dossiersService.getDossiers as jest.Mock).mockImplementation(async (params: any) => {
        if (params.unscheduledOnly) {
          return {
            data: [
              {
                id: 'missing-date-1',
                code: 'HS-MISSING-01',
                name: 'Tour Hoàn Tất Thiếu Ngày',
                status: 'COMPLETED',
                customerName: 'Khách Thiếu Ngày',
              },
            ],
            meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
          };
        }

        if (params.page === 1) {
          return {
            data: [
              {
                id: 'sched-page-0',
                code: 'HS-SCHED-00',
                name: 'Tour Approved Page 1',
                status: 'APPROVED',
                startDate: todayStr,
                endDate: todayStr,
                customer: { displayName: 'Khách Đã Duyệt Page 1' },
              },
              {
                id: 'sched-page-1',
                code: 'HS-SCHED-01',
                name: 'Tour Page 1',
                status: 'COMPLETED',
                startDate: todayStr,
                endDate: todayStr,
                customer: { displayName: 'Khách Page 1' },
              },
            ],
            meta: { page: 1, pageSize: 100, total: 3, totalPages: 2 },
          };
        }

        return {
          data: [
            {
              id: 'sched-page-2',
              code: 'HS-SCHED-02',
              name: 'Tour Page 2',
              status: 'LOCKED',
              startDate: todayStr,
              endDate: todayStr,
              customer: { displayName: 'Khách Page 2' },
            },
          ],
          meta: { page: 2, pageSize: 100, total: 3, totalPages: 2 },
        };
      });

      render(
        <QueryClientProvider client={qc}>
          <CeoCalendarView />
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByText('Khách Đã Duyệt Page 1')).toBeInTheDocument();
        expect(screen.getByText('Khách Page 1')).toBeInTheDocument();
        expect(screen.getByText('Khách Page 2')).toBeInTheDocument();
      });

      expect(
        screen.getByText(/Hồ sơ chưa có ngày khởi hành \(1\)/i),
      ).toBeInTheDocument();
      const missingLink = screen.getByRole('link', { name: /HS-MISSING-01/i });
      expect(missingLink).toHaveAttribute('href', '/dossiers/missing-date-1');

      const unscheduledGrid = missingLink.parentElement;
      expect(unscheduledGrid?.className).toContain(
        'grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))]',
      );
      expect(unscheduledGrid?.parentElement?.className).toContain('max-h-60');
      expect(unscheduledGrid?.parentElement?.className).toContain('overflow-y-auto');

      const unscheduledBadge = within(missingLink)
        .getByText('Hoàn tất')
        .closest('span[style]');
      expect(unscheduledBadge?.className).toContain('whitespace-nowrap');
      expect(unscheduledBadge?.className).toContain('shrink-0');

      expect(dossiersService.getDossiers).toHaveBeenCalledWith(
        expect.objectContaining({
          statuses: ['APPROVED', 'COMPLETED', 'LOCKED'],
          page: 1,
          limit: 100,
          scheduleFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          scheduleTo: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        }),
        expect.any(Object),
      );
      expect(dossiersService.getDossiers).toHaveBeenCalledWith(
        expect.objectContaining({
          statuses: ['APPROVED', 'COMPLETED', 'LOCKED'],
          unscheduledOnly: true,
        }),
        expect.any(Object),
      );
      // COMPANY scope must never pin a salesUserId filter
      for (const [params] of (dossiersService.getDossiers as jest.Mock).mock.calls) {
        expect(params.salesUserId).toBeUndefined();
      }
    });

    it('isolates OWN_SALES schedule strictly by salesUserId, stays fail-closed when ID is missing, and adjusts unscheduled CTA to "Xem hồ sơ"', async () => {
      const getDossiers = dossiersService.getDossiers as jest.Mock;
      getDossiers.mockReset();

      // Fail-closed: OWN_SALES without salesUserId must NOT fire any unscoped query
      const qcEmpty = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      const { unmount: unmountEmpty } = render(
        <QueryClientProvider client={qcEmpty}>
          <CeoCalendarView scope="OWN_SALES" />
        </QueryClientProvider>,
      );
      expect(getDossiers).not.toHaveBeenCalled();
      unmountEmpty();

      const todayStr = dayjs().format('YYYY-MM-DD');
      getDossiers.mockImplementation(async (params: any) => {
        if (params.unscheduledOnly) {
          return {
            data: [
              {
                id: 'sales-a-missing',
                code: 'HS-SA-MISS',
                name: 'Tour Anh A Thiếu Ngày',
                status: 'APPROVED',
                customer: { displayName: 'Khách Anh A Thiếu Ngày' },
              },
            ],
            meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
          };
        }
        return {
          data: [
            {
              id: 'sales-a-1',
              code: 'HS-SA-01',
              name: 'Tour Anh A',
              status: 'APPROVED',
              startDate: todayStr,
              endDate: todayStr,
              customer: { displayName: 'Khách Riêng Anh A' },
            },
          ],
          meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
        };
      });

      const qcSalesA = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      render(
        <QueryClientProvider client={qcSalesA}>
          <CeoCalendarView scope="OWN_SALES" salesUserId="sales-a" />
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByText('Khách Riêng Anh A')).toBeInTheDocument();
      });

      expect(
        screen.getByText(/liên hệ Điều hành\/CEO để bổ sung/i),
      ).toBeInTheDocument();
      const missingLink = screen.getByRole('link', { name: /HS-SA-MISS/i });
      expect(within(missingLink).getByText('Xem hồ sơ')).toBeInTheDocument();
      expect(within(missingLink).queryByText('Bổ sung')).not.toBeInTheDocument();

      expect(getDossiers).toHaveBeenCalledWith(
        expect.objectContaining({
          statuses: ['APPROVED', 'COMPLETED', 'LOCKED'],
          salesUserId: 'sales-a',
          scheduleFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          scheduleTo: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        }),
        expect.any(Object),
      );
      expect(getDossiers).toHaveBeenCalledWith(
        expect.objectContaining({
          statuses: ['APPROVED', 'COMPLETED', 'LOCKED'],
          unscheduledOnly: true,
          salesUserId: 'sales-a',
        }),
        expect.any(Object),
      );
    });
  });
});
