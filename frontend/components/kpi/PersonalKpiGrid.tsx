'use client';

import React, { useRef, useState } from 'react';
import { App, Button, Progress, Skeleton, Tag, Tooltip, Typography } from 'antd';
import { CloseOutlined, EditOutlined, LockOutlined, PaperClipOutlined } from '@ant-design/icons';
import { KpiCalculationMode, KpiResultData, KpiTarget, KpiTargetSource } from '@/types/kpi';
import { ATTACHMENT_ACCEPT_ATTR } from '@/types/attachment';
import { formatAttachmentFileSize } from '@/lib/attachment-download';
import { validatePendingAttachments } from '@/lib/attachment-validation';
import {
  buildKpiScopeFilterBadges,
  formatKpiMetricValue,
  getKpiAchievementStatus,
  getKpiMetricLabel,
  getKpiPeriodLabel,
  getKpiProgressStrokeColor,
  getKpiSourceMeta,
  getKpiTargetCalculationMode,
} from '@/lib/kpi-display';
import { useKpiScopeLookups } from '@/hooks/use-kpi-scope-lookups';

const { Text, Title } = Typography;

interface PersonalKpiGridProps {
  items: KpiResultData[];
  isLoading?: boolean;
  emptyText?: string;
  canEditSelfTargets?: boolean;
  currentUserId?: string;
  onEditSelfTarget?: (target: KpiTarget) => void;
  onInspectTarget?: (kpi: KpiResultData) => void;
  onCompleteTarget?: (kpi: KpiResultData, stagedFiles?: File[]) => void;
  pendingFilesByTarget?: Record<string, File[]>;
  onChangePendingFiles?: (targetId: string, files: File[]) => void;
}

export default function PersonalKpiGrid({
  items,
  isLoading = false,
  emptyText = 'Chưa có mục tiêu KPI nào trong kỳ này.',
  canEditSelfTargets = false,
  currentUserId,
  onEditSelfTarget,
  onInspectTarget,
  onCompleteTarget,
  pendingFilesByTarget,
  onChangePendingFiles,
}: PersonalKpiGridProps) {
  const { message } = App.useApp();
  const scopeLookups = useKpiScopeLookups(items);
  const [localPendingFiles, setLocalPendingFiles] = useState<Record<string, File[]>>({});
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const activePendingMap = pendingFilesByTarget ?? localPendingFiles;

  const updatePendingFiles = (targetId: string, nextFiles: File[]) => {
    if (onChangePendingFiles) {
      onChangePendingFiles(targetId, nextFiles);
      return;
    }
    setLocalPendingFiles((prev) => ({
      ...prev,
      [targetId]: nextFiles,
    }));
  };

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
        const scopeBadges = buildKpiScopeFilterBadges(
          kpi.target.scopeFilters ?? kpi.target.metricMeta?.scopeFilters,
          scopeLookups,
        );
        const strokeColor = getKpiProgressStrokeColor(kpi.achievementRate);
        const calcMode = getKpiTargetCalculationMode(
          kpi.target.metricCode,
          kpi.target.metricMeta,
        );
        const canQuickComplete =
          Boolean(onCompleteTarget) &&
          !kpi.isLocked &&
          calcMode === KpiCalculationMode.TASK_DRIVEN &&
          (!currentUserId || kpi.target.userId === currentUserId);
        const metricLabel = getKpiMetricLabel(kpi.target.metricCode, kpi.target.metricMeta);
        const cardFiles = activePendingMap[kpi.target.id] ?? [];

        return (
          <div
            key={kpi.target.id}
            onClick={() => onInspectTarget?.(kpi)}
            className={`rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-4 transition-colors ${
              onInspectTarget
                ? 'cursor-pointer hover:border-[var(--color-primary-700)]'
                : ''
            }`}
          >
            <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
              {onInspectTarget ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onInspectTarget(kpi);
                  }}
                  className="cursor-pointer border-0 bg-transparent p-0 text-left text-[11px] font-semibold tracking-wider uppercase text-[var(--color-text-muted)] hover:text-[var(--color-primary-700)]"
                >
                  {getKpiMetricLabel(kpi.target.metricCode, kpi.target.metricMeta)}
                </button>
              ) : (
                <Text className="text-[11px] font-semibold tracking-wider uppercase text-[var(--color-text-muted)]">
                  {getKpiMetricLabel(kpi.target.metricCode, kpi.target.metricMeta)}
                </Text>
              )}
              <div className="flex flex-wrap items-center gap-1">
                {kpi.isLocked && (
                  <Tag icon={<LockOutlined />} className="skylux-status-neutral m-0">
                    Đã chốt
                  </Tag>
                )}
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
              {formatKpiMetricValue(
                kpi.target.metricCode,
                kpi.actualValue,
                kpi.target.metricMeta,
              )}
            </Title>

            <div className="mt-1 mb-2 flex items-center justify-between gap-2 text-sm text-[var(--color-text-muted)]">
              <span>
                Chỉ tiêu:{' '}
                <strong className="font-mono tabular-nums text-[var(--color-text)]">
                  {formatKpiMetricValue(
                    kpi.target.metricCode,
                    kpi.target.targetValue,
                    kpi.target.metricMeta,
                  )}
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
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditSelfTarget(kpi.target);
                    }}
                  >
                    Sửa
                  </Button>
                )}
            </div>

            <div className="mb-2 flex flex-wrap items-center gap-1">
              <Tag className={`${statusMeta.className} m-0 font-mono tabular-nums`}>
                {statusMeta.label}
              </Tag>
              {typeof kpi.attachmentCount === 'number' && kpi.attachmentCount > 0 && (
                <Tag
                  icon={<PaperClipOutlined />}
                  className="skylux-status-neutral m-0 text-[11px] font-mono tabular-nums"
                >
                  {kpi.attachmentCount} tệp đã nộp
                </Tag>
              )}
              {scopeBadges.map((badge) => (
                <Tag key={badge.key} className="skylux-status-neutral m-0 text-[11px]">
                  {badge.label}
                </Tag>
              ))}
            </div>

            <Progress
              percent={kpi.achievementRate}
              strokeColor={strokeColor}
              showInfo
              size={{ height: 8 }}
              format={(percent) => (
                <span className="font-mono tabular-nums">{percent}%</span>
              )}
            />

            {canQuickComplete && onCompleteTarget && (
              <div
                className="mt-3 space-y-2 border-t border-[var(--color-divider)] pt-2"
                onClick={(e) => e.stopPropagation()}
              >
                <input
                  ref={(el) => {
                    fileInputRefs.current[kpi.target.id] = el;
                  }}
                  type="file"
                  multiple
                  accept={ATTACHMENT_ACCEPT_ATTR}
                  aria-label={`Chọn tệp báo cáo cho ${metricLabel}`}
                  className="hidden"
                  onChange={(e) => {
                    const chosen = Array.from(e.target.files ?? []);
                    e.currentTarget.value = '';
                    if (chosen.length === 0) return;
                    const { nextFiles, errors } = validatePendingAttachments(
                      chosen,
                      cardFiles,
                    );
                    if (errors.length > 0) {
                      message.error(errors[0]);
                    }
                    if (nextFiles.length !== cardFiles.length) {
                      updatePendingFiles(kpi.target.id, nextFiles);
                    }
                  }}
                />

                {cardFiles.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-2">
                    <div className="flex flex-wrap gap-1">
                      {cardFiles.map((file, idx) => (
                        <span
                          key={`${file.name}-${file.size}-${idx}`}
                          className="inline-flex max-w-full items-center gap-1 rounded bg-[var(--color-surface-muted)] px-1.5 py-0.5 text-[11px] text-[var(--color-text)]"
                        >
                          <PaperClipOutlined className="shrink-0 text-[11px] text-[var(--color-text-muted)]" />
                          <span className="truncate max-w-[130px] font-medium">
                            {file.name}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--color-text-muted)]">
                            ({formatAttachmentFileSize(file.size)})
                          </span>
                          <button
                            type="button"
                            aria-label={`Bỏ tệp ${file.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              updatePendingFiles(
                                kpi.target.id,
                                cardFiles.filter((_, fileIdx) => fileIdx !== idx),
                              );
                            }}
                            className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[var(--color-text-muted)] hover:text-[var(--color-danger)]"
                          >
                            <CloseOutlined className="text-[10px]" />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="text-[11px] text-[var(--color-text-muted)]">
                      Sẽ gửi kèm khi bấm Hoàn tất (tùy chọn)
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Tooltip title="Đính kèm Word, PDF, Excel, PowerPoint hoặc ảnh (không bắt buộc)">
                    <Button
                      size="small"
                      icon={<PaperClipOutlined />}
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputRefs.current[kpi.target.id]?.click();
                      }}
                    >
                      {cardFiles.length > 0 ? `Tải tệp (${cardFiles.length})` : 'Tải tệp'}
                    </Button>
                  </Tooltip>
                  <Button
                    type="primary"
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCompleteTarget(kpi, cardFiles);
                    }}
                  >
                    Hoàn tất
                  </Button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
