'use client';

import React, { useMemo } from 'react';
import { Card, Empty, Skeleton, Steps, Tag } from 'antd';
import type { DossierItem } from '@/types/dossier';
import type { EstimateItem } from '@/types/estimate';
import type { DossierStatusMetaItem } from '@/lib/dossier-status-metadata';
import {
  buildDossierWorkflowSteps,
  type WorkflowHistoryStepRecord,
} from '../utils/dossier-steps';

export interface DossierStepsCardProps {
  isLoading?: boolean;
  currentEstimate?: EstimateItem | Record<string, unknown> | null;
  estimate?: EstimateItem | null;
  dossier?: DossierItem | null;
  workflowHistory?: WorkflowHistoryStepRecord[];
  meta: Pick<DossierStatusMetaItem, 'label' | 'className'> & { step?: number };
  dossierStatus?: string;
}

export function DossierStepsCard({
  isLoading,
  currentEstimate,
  estimate,
  dossier,
  workflowHistory,
  meta,
  dossierStatus,
}: DossierStepsCardProps) {
  const stepPlan = useMemo(
    () =>
      buildDossierWorkflowSteps({
        dossierStatus,
        dossier,
        estimate,
        currentEstimate,
        workflowHistory,
      }),
    [dossierStatus, dossier, estimate, currentEstimate, workflowHistory],
  );

  const styledItems = useMemo(
    () =>
      stepPlan.items.map((item) => ({
        ...item,
        content: item.content ? (
          <span className="font-mono text-xs tabular-nums text-[var(--color-text-muted)]">
            {item.content}
          </span>
        ) : undefined,
      })),
    [stepPlan.items],
  );

  const hasData = Boolean(dossier || currentEstimate || estimate);

  return (
    <Card
      className="ceo-card"
      title="Quy trình duyệt hồ sơ"
      extra={
        hasData && meta?.label ? (
          <Tag className={`${meta.className} m-0 font-medium`}>{meta.label}</Tag>
        ) : null
      }
    >
      {isLoading ? (
        <Skeleton active paragraph={{ rows: 2 }} />
      ) : hasData ? (
        <Steps current={stepPlan.current} responsive items={styledItems} />
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="Hồ sơ chưa có dữ liệu"
        />
      )}
    </Card>
  );
}
