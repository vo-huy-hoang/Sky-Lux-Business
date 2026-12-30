'use client';

import React from 'react';
import Link from 'next/link';
import { DatePicker, Select } from 'antd';
import {
  ArrowRightOutlined,
  BarChartOutlined,
  CalendarOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useAuthStore } from '@/lib/stores/auth-store';

interface CeoExportActionsProps {
  allTime: boolean;
  onToggleAllTime: (allTime: boolean) => void;
  anchorDate: dayjs.Dayjs;
  onDateChange: (dateString: string) => void;
}

export default function CeoExportActions({
  allTime,
  onToggleAllTime,
  anchorDate,
  onDateChange,
}: CeoExportActionsProps) {
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const canViewReports = hasPermission('report.view');

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 items-center">
          <div className="flex min-h-[56px] w-full max-w-[400px] items-center gap-2 px-1 py-1.5">
            <div className="flex min-w-0 items-center gap-2">
              <CalendarOutlined className="shrink-0 text-sm text-[var(--color-text-muted)]" />
              <div className="min-w-0">
                <div className="text-xs leading-tight text-[var(--color-text-muted)]">
                  Kỳ báo cáo
                </div>
                <div className="flex items-center gap-1">
                  <Select
                    aria-label="Chế độ kỳ báo cáo"
                    value={allTime ? 'ALL_TIME' : 'MONTHLY'}
                    onChange={(value) => onToggleAllTime(value === 'ALL_TIME')}
                    variant="borderless"
                    className="!w-[150px] !p-0 !text-sm [&_.ant-select-selection-item]:!font-semibold [&_.ant-select-selection-item]:!text-[var(--color-text)]"
                    options={[
                      { value: 'MONTHLY', label: 'Theo tháng' },
                      { value: 'ALL_TIME', label: 'Tất cả thời gian' },
                    ]}
                  />
                  {!allTime && (
                    <DatePicker
                      picker="month"
                      value={anchorDate}
                      onChange={(value) =>
                        value && onDateChange(value.startOf('month').format('YYYY-MM-DD'))
                      }
                      format="MM/YYYY"
                      allowClear={false}
                      inputReadOnly
                      variant="borderless"
                      className="!w-[88px] !p-0 !text-sm !font-semibold [&_.ant-picker-input>input]:!cursor-pointer [&_.ant-picker-input>input]:!font-semibold [&_.ant-picker-input>input]:!text-[var(--color-text)]"
                      aria-label="Kỳ báo cáo theo tháng"
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
        {canViewReports && (
          <div className="flex shrink-0 items-center justify-end">
            <Link
              href="/reports"
              className="group inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--color-primary-600)] bg-[var(--color-surface)] px-3.5 text-sm font-semibold text-[var(--color-primary-600)] transition-colors hover:bg-[var(--color-primary-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary-600)]"
            >
              <BarChartOutlined className="text-sm" />
              <span>Trung tâm báo cáo</span>
              <ArrowRightOutlined className="text-xs transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
