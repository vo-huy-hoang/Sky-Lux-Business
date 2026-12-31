'use client';

import React from 'react';
import { Skeleton } from 'antd';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  FolderOpenOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import type {
  DossierKpiBucket,
  DossierListSummary,
} from './useDossiersListController';

export interface DossierListKpiBarProps {
  summary: DossierListSummary;
  isLoading: boolean;
  isOperator: boolean;
  activeBucket?: DossierKpiBucket;
  onSelectBucket?: (bucket: DossierKpiBucket) => void;
}

export const DossierListKpiBar: React.FC<DossierListKpiBarProps> = ({
  summary,
  isLoading,
  isOperator,
  activeBucket,
  onSelectBucket,
}) => {
  const kpis: Array<{
    key: DossierKpiBucket;
    label: string;
    value: number;
    icon: React.ReactNode;
    bubbleClass: string;
  }> = [
    {
      key: 'total',
      label: 'Tổng hồ sơ',
      value: summary.total,
      icon: <FolderOpenOutlined />,
      bubbleClass:
        'bg-[var(--color-primary-soft)] text-[var(--color-primary-700)]',
    },
    {
      key: 'waiting',
      label: 'Chờ xử lý',
      value: summary.waiting,
      icon: <ClockCircleOutlined />,
      bubbleClass: 'bg-[var(--color-gold-soft)] text-[var(--color-gold)]',
    },
    {
      key: 'needsChanges',
      label: 'Cần bổ sung',
      value: summary.needsChanges,
      icon: <WarningOutlined />,
      bubbleClass:
        'bg-[var(--color-warning-soft)] text-[var(--color-warning-strong)]',
    },
    {
      key: 'approved',
      label: 'Đã duyệt',
      value: summary.approved,
      icon: <CheckCircleOutlined />,
      bubbleClass:
        'bg-[var(--color-primary-soft)] text-[var(--color-primary-700)]',
    },
  ];

  const isInteractive = typeof onSelectBucket === 'function';

  return (
    <div
      className={`grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4 ${
        isOperator ? 'op-kpi-row' : ''
      }`}
      role="group"
      aria-label="Tổng quan trạng thái hồ sơ"
    >
      {kpis.map((item) => {
        const isSelected = activeBucket === item.key;
        const isFilteredBucket = isSelected && item.key !== 'total';

        const surfaceClass = isFilteredBucket
          ? 'border-[var(--color-primary-700)] bg-[var(--color-surface-muted)] shadow-[0_1px_2px_rgb(16_24_20_/_0.05)]'
          : isSelected
            ? 'border-[var(--color-total-row-border)] bg-[var(--color-surface)] shadow-[0_1px_2px_rgb(16_24_20_/_0.04)]'
            : 'border-[var(--color-border)] bg-[var(--color-surface)] shadow-[0_1px_2px_rgb(16_24_20_/_0.04)] hover:border-[var(--color-task-card-hover-border)] hover:bg-[var(--color-surface-hover)]';

        const content = (
          <span className="flex w-full min-w-0 items-center gap-3.5">
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg ${item.bubbleClass}`}
              aria-hidden="true"
            >
              {item.icon}
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="flex items-center justify-between gap-2">
                <span
                  title={item.label}
                  className="truncate text-[13px] font-medium text-[var(--color-text-muted)]"
                >
                  {item.label}
                </span>
                {isFilteredBucket && (
                  <span className="shrink-0 rounded-md bg-[var(--color-primary-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-primary-800)]">
                    Đang lọc
                  </span>
                )}
              </span>
              <span className="mt-0.5 block text-2xl font-bold leading-tight tabular-nums text-[var(--color-primary-900)]">
                {isLoading ? (
                  <Skeleton.Input
                    active
                    size="small"
                    style={{ width: 64, minWidth: 0 }}
                  />
                ) : (
                  item.value
                )}
              </span>
            </span>
          </span>
        );

        if (isInteractive) {
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={isSelected}
              data-testid={`dossier-kpi-${item.key}`}
              onClick={() => onSelectBucket(item.key)}
              className={`flex w-full cursor-pointer items-center rounded-[10px] border px-4 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-700)] ${surfaceClass}`}
            >
              {content}
            </button>
          );
        }

        return (
          <div
            key={item.key}
            data-testid={`dossier-kpi-${item.key}`}
            className={`flex w-full items-center rounded-[10px] border px-4 py-3.5 ${surfaceClass}`}
          >
            {content}
          </div>
        );
      })}
    </div>
  );
};
