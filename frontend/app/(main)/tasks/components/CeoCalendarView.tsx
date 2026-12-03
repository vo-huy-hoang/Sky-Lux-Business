'use client';

import React from 'react';
import Link from 'next/link';
import { Spin, Alert, Button, Collapse } from 'antd';
import { CalendarOutlined, WarningOutlined, ArrowRightOutlined } from '@ant-design/icons';
import { useCalendarState } from './calendar/useCalendarState';
import CalendarHeaderToolbar from './calendar/CalendarHeaderToolbar';
import CalendarMonthGrid from './calendar/CalendarMonthGrid';
import CalendarWeekGrid from './calendar/CalendarWeekGrid';
import CalendarDayGrid from './calendar/CalendarDayGrid';
import CalendarLegendBar from './calendar/CalendarLegendBar';
import {
  getDossierCustomerDisplayName,
  getScheduleStatusMeta,
} from './calendar/calendar-projection';

export * from './calendar/calendar-types';

export default function CeoCalendarView() {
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
  } = useCalendarState();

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
                    <WarningOutlined className="text-[var(--color-warning)]" />
                    <span>
                      Hồ sơ chưa có ngày khởi hành ({unscheduledDossiers.length})
                    </span>
                    <span className="text-xs font-normal text-[var(--color-text-muted)]">
                      — Các hồ sơ Hoàn tất / Đã khóa thiếu ngày đi sẽ chưa thể hiển thị trên lưới lịch
                    </span>
                  </div>
                ),
                children: (
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {unscheduledDossiers.map((dossier) => {
                      const statusMeta = getScheduleStatusMeta(dossier.status);
                      const customerName = getDossierCustomerDisplayName(dossier);

                      return (
                        <Link
                          key={dossier.id}
                          href={`/dossiers/${dossier.id}`}
                          className="group flex items-center justify-between gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-xs transition-all hover:border-[var(--color-primary-600)] hover:shadow-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-semibold text-[var(--color-text-muted)]">
                                {dossier.code}
                              </span>
                              <span
                                className="rounded border px-1.5 py-0 text-[10px] font-bold"
                                style={statusMeta.badgeStyle}
                              >
                                {statusMeta.label}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate font-medium text-[var(--color-text)]">
                              {dossier.name}
                            </div>
                            <div className="truncate text-[11px] text-[var(--color-text-muted)]">
                              {customerName}
                            </div>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[var(--color-primary-700)] group-hover:underline">
                            <CalendarOutlined />
                            <span>Bổ sung</span>
                            <ArrowRightOutlined className="text-[10px]" />
                          </span>
                        </Link>
                      );
                    })}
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
            <Spin description="Đang tải dữ liệu lịch trình (Hoàn tất & Đã khóa)..." />
          </div>
        )}

        {isError && (
          <Alert
            type="error"
            showIcon
            title="Không thể tải dữ liệu hồ sơ"
            description="Có lỗi khi lấy danh sách hồ sơ hoàn tất và đã khóa từ API. Vui lòng thử lại."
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

        {/* Thanh chú giải 4 mảng màu chuẩn & trạng thái */}
        <CalendarLegendBar />
      </div>
    </div>
  );
}
