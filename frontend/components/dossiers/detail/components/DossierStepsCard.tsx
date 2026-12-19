'use client';

import React, { useMemo, useState } from 'react';
import { Button, Card, Empty, Skeleton, Steps, Tag } from 'antd';
import type { DossierItem } from '@/types/dossier';
import type { EstimateItem } from '@/types/estimate';
import type { DossierStatusMetaItem } from '@/lib/dossier-status-metadata';
import {
  buildDossierWorkflowSteps,
  type WorkflowHistoryStepRecord,
} from '../utils/dossier-steps';
import { dateTime, TIMELINE_ACTION_LABELS } from '../types';
import { DossierWorkflowTimeline } from './DossierWorkflowTimeline';

export interface DossierStepsCardProps {
  isLoading?: boolean;
  currentEstimate?: EstimateItem | Record<string, unknown> | null;
  estimate?: EstimateItem | null;
  dossier?: DossierItem | null;
  workflowHistory?: Array<
    WorkflowHistoryStepRecord & {
      id?: string;
      comment?: string;
      actor?: { fullName?: string };
      actorName?: string;
    }
  >;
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
  const [expanded, setExpanded] = useState(false);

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

  const latestStepSummary = useMemo(() => {
    if (Array.isArray(workflowHistory) && workflowHistory.length > 0) {
      const sorted = [...workflowHistory].sort((a, b) => {
        const aMs = a?.createdAt ? Date.parse(a.createdAt) : 0;
        const bMs = b?.createdAt ? Date.parse(b.createdAt) : 0;
        return (Number.isNaN(bMs) ? 0 : bMs) - (Number.isNaN(aMs) ? 0 : aMs);
      });
      const latest = sorted[0];
      const actionMeta = latest?.action
        ? TIMELINE_ACTION_LABELS[latest.action]
        : undefined;
      return {
        label: actionMeta?.label || latest?.action || meta.label,
        time: latest?.createdAt ? dateTime(latest.createdAt) : undefined,
        actor: latest?.actor?.fullName || latest?.actorName,
      };
    }

    const activeStep =
      stepPlan.items[stepPlan.current] ||
      stepPlan.items[stepPlan.items.length - 1];
    const stepContent =
      typeof activeStep?.content === 'string' ? activeStep.content.trim() : '';
    const looksLikeTimestamp = /^\d{2}:\d{2}\s+\d{2}\/\d{2}\/\d{4}$/.test(
      stepContent,
    );
    return {
      label: String(activeStep?.title || meta.label || 'Khởi tạo hồ sơ'),
      time: looksLikeTimestamp ? stepContent : undefined,
      actor: undefined,
    };
  }, [workflowHistory, stepPlan, meta.label]);

  const hasData = Boolean(dossier || currentEstimate || estimate);

  return (
    <Card
      className="ceo-card"
      data-testid="dossier-workflow-summary-card"
      styles={{ body: { padding: '14px 18px' } }}
    >
      {isLoading ? (
        <Skeleton active paragraph={{ rows: 1 }} title={false} />
      ) : hasData ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
              <span className="text-sm font-bold text-slate-900">
                Quy trình duyệt
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs">
                <span className="text-slate-500">Hiện tại:</span>
                {meta?.label && (
                  <Tag className={`${meta.className} m-0 font-medium`}>
                    {meta.label}
                  </Tag>
                )}
              </span>
              <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                <span className="text-slate-500">Bước gần nhất:</span>
                <strong className="text-slate-800">
                  {latestStepSummary.label}
                </strong>
                {latestStepSummary.actor && (
                  <span className="text-slate-500">
                    ({latestStepSummary.actor})
                  </span>
                )}
                {latestStepSummary.time && latestStepSummary.time !== '-' && (
                  <span className="font-mono text-[11px] text-slate-400">
                    • {latestStepSummary.time}
                  </span>
                )}
              </span>
            </div>

            <Button
              size="small"
              type="link"
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
              className="p-0 h-auto text-xs font-semibold text-emerald-700"
            >
              {expanded
                ? 'Thu gọn lịch sử'
                : 'Xem toàn bộ quy trình & lịch sử'}
            </Button>
          </div>

          {expanded && (
            <div className="space-y-4 border-t border-slate-100 pt-4">
              <Steps current={stepPlan.current} responsive items={styledItems} />
              <DossierWorkflowTimeline
                workflowHistory={workflowHistory || []}
                estimate={estimate}
                dossier={dossier}
              />
            </div>
          )}
        </div>
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="Hồ sơ chưa có dữ liệu"
        />
      )}
    </Card>
  );
}
