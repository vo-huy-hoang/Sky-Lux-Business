'use client';

import React, { useMemo } from 'react';
import { Dayjs } from 'dayjs';
import { DossierItem } from '@/types/dossier';
import { resolveSegment } from './calendar-types';
import {
  getDossierCustomerDisplayName,
  projectWeekSchedule,
} from './calendar-projection';
import { ScheduleStatusBadge } from './ScheduleStatusBadge';

interface CalendarWeekGridProps {
  currentDate: Dayjs;
  dossiers: DossierItem[];
  onOpenDossier: (dossierId: string) => void;
}

export default function CalendarWeekGrid({
  currentDate,
  dossiers,
  onOpenDossier,
}: CalendarWeekGridProps) {
  const weekColumns = useMemo(
    () => projectWeekSchedule(dossiers || [], currentDate),
    [dossiers, currentDate],
  );

  return (
    <div className="space-y-3">
      <div className="w-full overflow-x-auto pb-2">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-7 gap-2">
            {weekColumns.map((day) => (
              <div
                key={day.dayStr}
                className="flex min-h-[220px] flex-col rounded-xl border border-slate-200 bg-white p-3"
              >
                <div className="mb-2 border-b border-slate-100 pb-2 text-center">
                  <div className="text-xs font-bold text-slate-500 uppercase">
                    {day.date.format('ddd')}
                  </div>
                  <div
                    className={`mx-auto mt-1 flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${
                      day.isToday
                        ? 'bg-[var(--color-primary-700)] text-white'
                        : 'text-slate-800'
                    }`}
                  >
                    {day.dayNumber}
                  </div>
                </div>

                <div className="flex-1 space-y-1.5 overflow-y-auto">
                  {day.dossiers.map((d) => {
                    const seg = resolveSegment(d);
                    const cName = getDossierCustomerDisplayName(d);

                    return (
                      <div
                        key={d.id}
                        onClick={() => onOpenDossier(d.id)}
                        style={{
                          backgroundColor: seg.bgTint,
                          borderColor: seg.borderColor,
                          color: seg.textColor,
                          borderLeftColor: seg.accentBorder,
                          borderLeftWidth: '3.5px',
                        }}
                        className="cursor-pointer rounded border p-1.5 text-xs font-semibold hover:brightness-95"
                      >
                        <div className="truncate">{cName}</div>
                        <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px]">
                          <span className="opacity-80 truncate">{seg.label}</span>
                          <ScheduleStatusBadge status={d.status} compact />
                        </div>
                      </div>
                    );
                  })}
                  {day.dossiers.length === 0 && (
                    <div className="mt-8 text-center text-xs text-slate-300">
                      Không có lịch
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
