'use client';

import React from 'react';
import { CheckCircleOutlined, LockOutlined } from '@ant-design/icons';
import { getScheduleStatusMeta } from './calendar-projection';

interface ScheduleStatusBadgeProps {
  status?: string | null;
  compact?: boolean;
  className?: string;
}

export const ScheduleStatusBadge: React.FC<ScheduleStatusBadgeProps> = ({
  status,
  compact = false,
  className = '',
}) => {
  const meta = getScheduleStatusMeta(status);

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded border font-bold ${
        compact ? 'px-1.5 py-0 text-[11px]' : 'px-1.5 py-0.5 text-[11px]'
      } ${className}`}
      style={meta.badgeStyle}
    >
      {meta.code === 'LOCKED' ? <LockOutlined /> : <CheckCircleOutlined />}
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
};
