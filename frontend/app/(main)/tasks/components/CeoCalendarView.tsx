'use client';

import React from 'react';
import Link from 'next/link';
import { Spin, Alert, Button, Collapse } from 'antd';
import { CalendarOutlined, WarningOutlined } from '@ant-design/icons';
import { useCalendarState } from './calendar/useCalendarState';
import CalendarHeaderToolbar from './calendar/CalendarHeaderToolbar';
import CalendarMonthGrid from './calendar/CalendarMonthGrid';
import CalendarWeekGrid from './calendar/CalendarWeekGrid';
import CalendarDayGrid from './calendar/CalendarDayGrid';
import CalendarLegendBar from './calendar/CalendarLegendBar';
import { ScheduleStatusBadge } from './calendar/ScheduleStatusBadge';
import { getDisplayCode } from '@/lib/display-code';
import type { TaskScheduleScope } from '@/lib/authorization-policy';
import {
  getDossierCustomerDisplayName,
  SCHEDULE_STATUS_LABELS_TEXT,
} from './calendar/calendar-projection';

export * from './calendar/calendar-types';

export interface ScheduleCalendarViewProps {
  scope?: TaskScheduleScope;
  salesUserId?: string;
}

export default function CeoCalendarView({
  scope = 'COMPANY',
  salesUserId,
}: ScheduleCalendarViewProps = {}) {
  const isOwnSalesScope = scope === 'OWN_SALES';
  const {
    currentDate,
    viewMode,
    setViewMode,
    isLoading,
    isError,
    refetch,
    scheduleDossiers,
    unscheduledDossiers,
    handlePrev,
    handleNext,
    handleToday,
    headerTitle,
    weeksMatrix,
    weekEventsMap,
    handleOpenDossier,
  } = useCalendarState({ scope, salesUserId });

  return (
    <div className="w-full space-y-4">
      {unscheduledDossiers.length > 0 && (
        <div className="w-full rounded-xl border border-[var(--color-warning)]/40 bg-[var(--color-warning-soft)] px-4 py-3 shadow-2xs">
          <Collapse
            ghost
            size="small"
            defaultActiveKey={['unscheduled']}
            items={[
              {
                key: 'unscheduled',
                label: (
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--color-text)]">
                    <WarningOutlined
                      aria-hidden="true"
                      className="shrink-0 text-[var(--color-warning)]"
                    />
                    <span>
                      Hồ sơ chưa có ngày khởi hành ({unscheduledDossiers.length})
                    </span>
                    <span className="text-xs font-normal text-[var(--color-text-muted)]">
                      {isOwnSalesScope
                        ? `— Các hồ sơ ${SCHEDULE_STATUS_LABELS_TEXT} của bạn thiếu ngày đi sẽ chưa hiển thị trên lịch (liên hệ Điều hành/CEO để bổ sung)`
                        : `— Các hồ sơ ${SCHEDULE_STATUS_LABELS_TEXT} thiếu ngày đi sẽ chưa thể hiển thị trên lưới lịch`}
                    </span>
                  </div>
                ),
                children: (
                  <div className="mt-2 max-h-60 overflow-y-auto p-0.5 pr-1">
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-2.5">
                      {unscheduledDossiers.map((dossier) => {
                        const customerName = getDossierCustomerDisplayName(dossier);

                        return (
                          <Link
                            key={dossier.id}
                            href={`/dossiers/${dossier.id}`}
                            className="group flex items-center justify-between gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-xs transition-all hover:border-[var(--color-primary-600)] hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary-600)]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="max-w-full truncate font-mono font-semibold text-[var(--color-text-muted)]">
                                  {getDisplayCode(dossier)}
                                </span>
                                <ScheduleStatusBadge
                                  status={dossier.status}
                                  compact
                                />
                              </div>
                              <div className="mt-0.5 truncate font-medium text-[var(--color-text)]">
                                {dossier.name}
                              </div>
                              <div className="truncate text-[11px] text-[var(--color-text-muted)]">
                                {customerName}
                              </div>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-[var(--color-primary-700)] group-hover:underline">
                              <CalendarOutlined
                                aria-hidden="true"
                                className="text-[14px]"
                              />
                              <span>{isOwnSalesScope ? 'Xem hồ sơ' : 'Bổ sung'}</span>
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* Khung chính Lịch */}
      <div className="w-full rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] sm:p-7">
        {/* Header Bar điều hướng và chuyển viewMode */}
        <CalendarHeaderToolbar
          headerTitle={headerTitle}
          viewMode={viewMode}
          onPrev={handlePrev}
          onNext={handleNext}
          onToday={handleToday}
          onChangeViewMode={setViewMode}
        />

        {/* Trạng thái Loading hoặc Lỗi */}
        {isLoading && (
          <div className="flex h-72 items-center justify-center">
            <Spin description={`Đang tải dữ liệu lịch trình (${SCHEDULE_STATUS_LABELS_TEXT})...`} />
          </div>
        )}

        {isError && (
          <Alert
            type="error"
            showIcon
            title="Không thể tải dữ liệu hồ sơ"
            description={`Có lỗi khi lấy danh sách hồ sơ ${SCHEDULE_STATUS_LABELS_TEXT.toLowerCase()} từ API. Vui lòng thử lại.`}
            action={
              <Button size="small" onClick={() => refetch()}>
                Tải lại
              </Button>
            }
            className="mb-4"
          />
        )}

        {/* LƯỚI LỊCH THÁNG (MONTH VIEW) */}
        {!isLoading && !isError && viewMode === 'MONTH' && (
          <CalendarMonthGrid
            weeksMatrix={weeksMatrix}
            weekEventsMap={weekEventsMap}
            onOpenDossier={handleOpenDossier}
          />
        )}

        {/* CHẾ ĐỘ XEM TUẦN (WEEK VIEW) */}
        {!isLoading && !isError && viewMode === 'WEEK' && (
          <CalendarWeekGrid
            currentDate={currentDate}
            dossiers={scheduleDossiers}
            onOpenDossier={handleOpenDossier}
          />
        )}

        {/* CHẾ ĐỘ XEM NGÀY (DAY VIEW) */}
        {!isLoading && !isError && viewMode === 'DAY' && (
          <CalendarDayGrid
            currentDate={currentDate}
            dossiers={scheduleDossiers}
            onOpenDossier={handleOpenDossier}
          />
        )}

        {/* Thanh chú giải 4 mảng màu chuẩn */}
        <CalendarLegendBar />
      </div>
    </div>
  );
}
