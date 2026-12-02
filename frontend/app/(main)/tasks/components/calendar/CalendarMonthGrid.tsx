'use client';

import React from 'react';
import { Tooltip } from 'antd';
import { CheckCircleOutlined, LockOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { WeekRow, WeekEventSpan, WEEKDAYS } from './calendar-types';
import { getScheduleStatusMeta } from './calendar-projection';

interface CalendarMonthGridProps {
  weeksMatrix: WeekRow[];
  weekEventsMap: Map<number, { events: WeekEventSpan[]; maxLanes: number }>;
  onOpenDossier: (dossierId: string) => void;
}

export default function CalendarMonthGrid({
  weeksMatrix,
  weekEventsMap,
  onOpenDossier,
}: CalendarMonthGridProps) {
  return (
    <div className="w-full overflow-x-auto pb-1">
      <div className="min-w-[680px] overflow-hidden rounded-xl border border-[var(--color-border)]">
        {/* Header: MON, TUE, WED, THU, FRI, SAT, SUN */}
        <div className="grid grid-cols-7 border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] text-center">
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              className="py-3 text-[12px] font-bold tracking-wider text-[var(--color-text)]"
            >
              {day}
            </div>
          ))}
        </div>

        {/* Thân bảng lịch: Các hàng tuần */}
        <div className="divide-y divide-[var(--color-border)]">
          {weeksMatrix.map((week, weekIndex) => {
            const weekData = weekEventsMap.get(weekIndex);
            const events = weekData?.events || [];
            const maxLanes = weekData?.maxLanes || 0;
            const rowMinHeight = Math.max(105, 38 + maxLanes * 28);

            return (
              <div
                key={week.startOfWeek.toString()}
                className="relative grid grid-cols-7"
                style={{ minHeight: `${rowMinHeight}px` }}
              >
                {/* 7 ô ngày trong tuần */}
                {week.days.map((day, dayIndex) => {
                  const isLastCol = dayIndex === 6;

                  return (
                    <div
                      key={day.date.toString()}
                      className={`relative p-2 transition-colors ${
                        !day.isCurrentMonth
                          ? 'calendar-diagonal-hatch'
                          : 'bg-[var(--color-surface)] hover:bg-[var(--color-surface-muted)]'
                      } ${!isLastCol ? 'border-r border-[var(--color-border)]' : ''}`}
                    >
                      {/* Số ngày ở góc trên bên phải */}
                      <div className="absolute top-2 right-2.5 z-10">
                        {day.isToday ? (
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--color-primary-700)] text-xs font-bold text-white shadow-xs">
                            {day.dayNumber}
                          </span>
                        ) : (
                          <span
                            className={`text-[13px] ${
                              day.isCurrentMonth
                                ? 'font-semibold text-[var(--color-text)]'
                                : 'font-medium text-[var(--color-text-soft)]'
                            }`}
                          >
                            {day.dayNumber}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Các thanh sự kiện ngang kéo dài nhiều ngày (multi-day spanning bars) */}
                <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
                  {events.map((ev) => {
                    const leftPercent = (ev.startIndex / 7) * 100;
                    const widthPercent = (ev.span / 7) * 100;
                    const topPx = 34 + ev.lane * 26;
                    const statusMeta = getScheduleStatusMeta(
                      ev.dossier.status || 'LOCKED',
                    );

                    return (
                      <div
                        key={`${ev.dossier.id}-${weekIndex}`}
                        className="pointer-events-auto absolute"
                        style={{
                          left: `calc(${leftPercent}% + 4px)`,
                          width: `calc(${widthPercent}% - 8px)`,
                          top: `${topPx}px`,
                          height: '23px',
                        }}
                      >
                        <Tooltip
                          title={
                            <div className="space-y-1 p-1 text-xs">
                              <div className="font-bold text-white">
                                {ev.dossier.name}
                              </div>
                              <div>
                                <span className="text-[var(--color-text-soft)]">Khách hàng:</span>{' '}
                                <span className="font-semibold text-[var(--color-gold-soft)]">
                                  {ev.customerName}
                                </span>
                              </div>
                              <div>
                                <span className="text-[var(--color-text-soft)]">Mã hồ sơ:</span>{' '}
                                {ev.dossier.code}
                              </div>
                              <div>
                                <span className="text-[var(--color-text-soft)]">Mảng:</span>{' '}
                                <span className="font-semibold">
                                  {ev.segment.label}
                                </span>
                              </div>
                              <div>
                                <span className="text-[var(--color-text-soft)]">Thời gian:</span>{' '}
                                {dayjs(ev.dossier.startDate).format('DD/MM/YYYY')} -{' '}
                                {ev.dossier.endDate
                                  ? dayjs(ev.dossier.endDate).format('DD/MM/YYYY')
                                  : 'Đang cập nhật'}
                              </div>
                              <div
                                className={`flex items-center gap-1 text-[11px] ${
                                  statusMeta.code === 'COMPLETED'
                                    ? 'text-[var(--color-gold-soft)]'
                                    : 'text-[var(--color-success-soft)]'
                                }`}
                              >
                                {statusMeta.code === 'LOCKED' ? (
                                  <LockOutlined />
                                ) : (
                                  <CheckCircleOutlined />
                                )}{' '}
                                {statusMeta.tooltipDescription}
                              </div>
                            </div>
                          }
                        >
                          <div
                            onClick={() => onOpenDossier(ev.dossier.id)}
                            style={{
                              backgroundColor: ev.segment.bgTint,
                              borderColor: ev.segment.borderColor,
                              color: ev.segment.textColor,
                              borderLeftColor: ev.isStartOfEvent
                                ? ev.segment.accentBorder
                                : ev.segment.borderColor,
                              borderLeftWidth: ev.isStartOfEvent ? '3.5px' : '1px',
                            }}
                            className={`flex h-full w-full cursor-pointer items-center justify-between gap-1 border px-2 text-[11.5px] font-semibold transition-all hover:brightness-95 hover:shadow-xs ${
                              ev.isStartOfEvent ? 'rounded-l-[4px]' : 'rounded-l-none'
                            } ${
                              ev.isEndOfEvent ? 'rounded-r-[4px]' : 'rounded-r-none'
                            }`}
                          >
                            <span className="truncate">{ev.customerName}</span>
                            {ev.isStartOfEvent && (
                              <span
                                className="shrink-0 rounded px-1 py-0 text-[9.5px] font-bold border"
                                style={statusMeta.badgeStyle}
                              >
                                {statusMeta.shortLabel}
                              </span>
                            )}
                          </div>
                        </Tooltip>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
