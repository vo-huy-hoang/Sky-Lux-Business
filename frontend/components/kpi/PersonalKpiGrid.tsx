'use client';

import React from 'react';
import { Button, Progress, Skeleton, Tag, Typography } from 'antd';
import { EditOutlined } from '@ant-design/icons';
import { KpiResultData, KpiTarget, KpiTargetSource } from '@/types/kpi';
import {
  formatKpiMetricValue,
  getKpiAchievementStatus,
  getKpiMetricLabel,
  getKpiPeriodLabel,
  getKpiSourceMeta,
} from '@/lib/kpi-display';

const { Text, Title } = Typography;

interface PersonalKpiGridProps {
  items: KpiResultData[];
  isLoading?: boolean;
  emptyText?: string;
  canEditSelfTargets?: boolean;
  currentUserId?: string;
  onEditSelfTarget?: (target: KpiTarget) => void;
}

export default function PersonalKpiGrid({
  items,
  isLoading = false,
  emptyText = 'Chưa có mục tiêu KPI nào trong kỳ này.',
  canEditSelfTargets = false,
  currentUserId,
  onEditSelfTarget,
}: PersonalKpiGridProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[1, 2].map((key) => (
          <div
            key={key}
            className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-4"
          >
            <Skeleton active paragraph={{ rows: 2 }} />
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--color-border)] bg-[var(--color-surface-muted)] px-4 py-6 text-center">
        <Text type="secondary">{emptyText}</Text>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
      {items.map((kpi) => {
        const sourceMeta = getKpiSourceMeta(kpi.target.source);
        const statusMeta = getKpiAchievementStatus(kpi.actualValue, kpi.achievementRate);
        const progressStatus =
          kpi.achievementRate >= 100
            ? 'success'
            : kpi.achievementRate < 50
            ? 'exception'
            : 'active';

        return (
          <div
            key={kpi.target.id}
            className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-4"
          >
            <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
              <Text className="font-medium text-[var(--color-text-muted)]">
                {getKpiMetricLabel(kpi.target.metricCode)}
              </Text>
              <div className="flex flex-wrap items-center gap-1">
                <Tag className={`${sourceMeta.className} m-0`}>
                  {sourceMeta.label}
                </Tag>
                <Tag className="skylux-status-neutral m-0">
                  {getKpiPeriodLabel(kpi.target.periodType)}
                </Tag>
              </div>
            </div>

            <Title
              level={3}
              className="m-0 font-mono tabular-nums text-[var(--color-success)]"
            >
              {formatKpiMetricValue(kpi.target.metricCode, kpi.actualValue)}
            </Title>

            <div className="mt-1 mb-2 flex items-center justify-between gap-2 text-sm text-[var(--color-text-muted)]">
              <span>
                Chỉ tiêu:{' '}
                <strong className="font-mono tabular-nums text-[var(--color-text)]">
                  {formatKpiMetricValue(kpi.target.metricCode, kpi.target.targetValue)}
                </strong>
              </span>
              {canEditSelfTargets &&
                onEditSelfTarget &&
                !kpi.isLocked &&
                kpi.target.source === KpiTargetSource.SELF_SET &&
                (!currentUserId || kpi.target.userId === currentUserId) && (
                  <Button
                    type="link"
                    size="small"
                    icon={<EditOutlined />}
                    className="h-auto p-0 text-xs font-semibold"
                    onClick={() => onEditSelfTarget(kpi.target)}
                  >
                    Sửa
                  </Button>
                )}
            </div>

            <div className="mb-2">
              <Tag className={`${statusMeta.className} m-0 font-mono tabular-nums`}>
                {statusMeta.label}
              </Tag>
            </div>

            <Progress
              percent={kpi.achievementRate}
              status={progressStatus}
              size={{ height: 8 }}
              format={(percent) => (
                <span className="font-mono tabular-nums">{percent}%</span>
              )}
            />
          </div>
        );
      })}
    </div>
  );
}
