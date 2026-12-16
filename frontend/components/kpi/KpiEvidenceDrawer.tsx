'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Alert, App, Drawer, Empty, Skeleton, Table, Tag, Typography } from 'antd';
import { LockOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useDownloadKpiAttachment, useTargetEvidence } from '@/hooks/use-kpis';
import AttachmentChipList from '@/components/attachments/AttachmentChipList';
import { AttachmentSummary } from '@/types/attachment';
import { useKpiScopeLookups } from '@/hooks/use-kpi-scope-lookups';
import { useTasksList } from '@/hooks/use-tasks';
import { useAuthStore } from '@/lib/stores/auth-store';
import { canViewTasks } from '@/lib/authorization-policy';
import {
  KpiEvidenceCompletionItem,
  KpiEvidenceCustomerItem,
  KpiEvidenceDossierItem,
  KpiEvidenceSupplierItem,
  KpiResultData,
} from '@/types/kpi';
import {
  buildKpiScopeFilterBadges,
  CUSTOMER_SEGMENT_LABELS,
  formatKpiMetricValue,
  getKpiMetricLabel,
} from '@/lib/kpi-display';
import { getDossierStatusMeta } from '@/lib/dossier-status-metadata';

const { Text } = Typography;

export interface KpiEvidenceDrawerProps {
  open: boolean;
  kpi: KpiResultData | null;
  onClose: () => void;
}

export default function KpiEvidenceDrawer(props: KpiEvidenceDrawerProps) {
  if (!props.open) return null;
  return <KpiEvidenceDrawerInner {...props} />;
}

function KpiEvidenceDrawerInner({
  open,
  kpi,
  onClose,
}: KpiEvidenceDrawerProps) {
  const { message } = App.useApp();
  const [pageState, setPageState] = useState<{ targetId?: string; page: number }>({
    targetId: undefined,
    page: 1,
  });
  const pageSize = 20;
  const targetId = kpi?.target.id;
  const page = targetId && pageState.targetId === targetId ? pageState.page : 1;

  const { data: resp, isLoading, isError } = useTargetEvidence(
    targetId,
    { page, pageSize },
    open && Boolean(targetId),
  );

  const scopeLookups = useKpiScopeLookups(kpi ? [kpi] : []);
  const evidence = resp?.data;
  const target = evidence?.target ?? kpi?.target;
  const scopeBadges = buildKpiScopeFilterBadges(
    target?.scopeFilters ?? target?.metricMeta?.scopeFilters,
    scopeLookups,
  );
  const items = evidence?.items ?? [];
  const meta = resp?.meta;
  const summary = evidence?.summary;
  const evidenceType = evidence?.evidenceType;

  const authUser = useAuthStore((state) => state.user);
  const canInspectTasks = canViewTasks(authUser);

  const { tasks: linkedTasks = [] } = useTasksList(
    { kpiTargetId: targetId, limit: 20 },
    {
      enabled:
        open &&
        Boolean(targetId) &&
        evidenceType === 'TASK_DRIVEN' &&
        canInspectTasks,
    },
  );

  const [downloadingAttachmentId, setDownloadingAttachmentId] = useState<string | null>(
    null,
  );
  const downloadAttachmentMutation = useDownloadKpiAttachment();

  const handleDownloadAttachment = async (attachment: AttachmentSummary) => {
    if (!targetId) return;
    setDownloadingAttachmentId(attachment.id);
    try {
      await downloadAttachmentMutation.mutateAsync({
        targetId,
        attachmentId: attachment.id,
      });
    } catch (error: any) {
      message.error(error?.message || 'Không thể tải tệp đính kèm');
    } finally {
      setDownloadingAttachmentId(null);
    }
  };

  const dossierColumns = [
    {
      title: 'Hồ sơ',
      key: 'dossier',
      render: (_: any, row: KpiEvidenceDossierItem) => (
        <div className="space-y-0.5">
          <Link
            href={`/dossiers/${row.id}`}
            className="font-mono font-semibold text-[var(--color-primary-700)] hover:underline"
          >
            {row.code}
          </Link>
          <div className="text-xs text-[var(--color-text)]">{row.name}</div>
        </div>
      ),
    },
    {
      title: 'Khách hàng',
      key: 'customer',
      render: (_: any, row: KpiEvidenceDossierItem) => (
        <div className="space-y-1">
          <div className="text-xs font-medium text-[var(--color-text)]">
            {row.customerName || '-'}
          </div>
          {row.customerType && (
            <Tag className="skylux-status-info m-0 text-[11px]">
              {CUSTOMER_SEGMENT_LABELS[row.customerType] || row.customerType}
            </Tag>
          )}
        </div>
      ),
    },
    {
      title: 'Trạng thái',
      key: 'status',
      render: (_: any, row: KpiEvidenceDossierItem) => {
        const statusMeta = getDossierStatusMeta(row.status);
        return (
          <div className="space-y-1">
            <Tag className={`${statusMeta.className} m-0`}>{statusMeta.label}</Tag>
            {(row.approvedAt || row.createdAt) && (
              <div className="text-[11px] font-mono tabular-nums text-[var(--color-text-muted)]">
                {dayjs(row.approvedAt || row.createdAt).format('DD/MM/YYYY')}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: evidenceType === 'DOSSIERS' ? 'Kết quả' : 'Đóng góp KPI',
      key: 'contribution',
      align: 'right' as const,
      render: (_: any, row: KpiEvidenceDossierItem) =>
        evidenceType === 'DOSSIERS' ? (
          <Tag className={`${row.isWon ? 'skylux-status-valid' : 'skylux-status-neutral'} m-0`}>
            {row.isWon ? 'Tính đạt' : 'Chưa chốt'}
          </Tag>
        ) : (
          <div className="text-right font-mono tabular-nums">
            <div className="font-semibold text-[var(--color-success)]">
              {formatKpiMetricValue(
                target?.metricCode || '',
                row.contributedValue,
                target?.metricMeta,
              )}
            </div>
            {typeof row.profit === 'number' && typeof row.revenueNet === 'number' && (
              <div className="text-[11px] text-[var(--color-text-muted)]">
                LN: {row.profit.toLocaleString('vi-VN')} đ
              </div>
            )}
          </div>
        ),
    },
  ];

  const buildCreatedAtColumn = <T extends { createdAt: string }>() => ({
    title: 'Ngày tạo',
    key: 'createdAt',
    render: (_: any, row: T) => (
      <span className="font-mono text-xs tabular-nums text-[var(--color-text-muted)]">
        {dayjs(row.createdAt).format('DD/MM/YYYY')}
      </span>
    ),
  });

  const customerColumns = [
    {
      title: 'Khách hàng',
      key: 'customer',
      render: (_: any, row: KpiEvidenceCustomerItem) => (
        <div className="space-y-0.5">
          <Link
            href={`/customers/${row.id}`}
            className="font-mono font-semibold text-[var(--color-primary-700)] hover:underline"
          >
            {row.code}
          </Link>
          <div className="text-xs text-[var(--color-text)]">{row.name}</div>
        </div>
      ),
    },
    {
      title: 'Phân khúc',
      key: 'customerType',
      render: (_: any, row: KpiEvidenceCustomerItem) => (
        <Tag className="skylux-status-info m-0">
          {CUSTOMER_SEGMENT_LABELS[row.customerType] || row.customerType}
        </Tag>
      ),
    },
    buildCreatedAtColumn<KpiEvidenceCustomerItem>(),
  ];

  const supplierColumns = [
    {
      title: 'Đối tác / NCC',
      key: 'supplier',
      render: (_: any, row: KpiEvidenceSupplierItem) => (
        <div className="space-y-0.5">
          <Link
            href="/suppliers"
            className="font-mono font-semibold text-[var(--color-primary-700)] hover:underline"
          >
            {row.code}
          </Link>
          <div className="text-xs text-[var(--color-text)]">{row.name}</div>
        </div>
      ),
    },
    {
      title: 'Loại đối tác',
      key: 'supplierTypeName',
      render: (_: any, row: KpiEvidenceSupplierItem) => (
        <Tag className="skylux-status-neutral m-0">
          {row.supplierTypeName || 'Đối tác'}
        </Tag>
      ),
    },
    buildCreatedAtColumn<KpiEvidenceSupplierItem>(),
  ];

  const completionColumns = [
    {
      title: 'Ghi nhận hoàn tất',
      key: 'completion',
      render: (_: any, row: KpiEvidenceCompletionItem) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Tag className="skylux-status-info m-0 text-[11px]">
              {row.source === 'TASK' ? 'Từ công việc' : 'Bấm Hoàn tất'}
            </Tag>
            {row.taskTitle && (
              <span className="text-xs font-medium text-[var(--color-text)]">
                {row.taskTitle}
              </span>
            )}
          </div>
          {row.note && (
            <div className="text-xs text-[var(--color-text-muted)]">
              Ghi chú: {row.note}
            </div>
          )}
          {row.attachments && row.attachments.length > 0 && (
            <div className="pt-1">
              <AttachmentChipList
                attachments={row.attachments}
                onDownload={handleDownloadAttachment}
                downloadingId={downloadingAttachmentId}
                compact
              />
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'Số ghi nhận',
      key: 'incrementBy',
      align: 'right' as const,
      render: (_: any, row: KpiEvidenceCompletionItem) => (
        <span className="font-mono font-semibold tabular-nums text-[var(--color-success)]">
          +{row.incrementBy}
        </span>
      ),
    },
    {
      title: 'Thời gian',
      key: 'completedAt',
      render: (_: any, row: KpiEvidenceCompletionItem) => (
        <span className="font-mono text-xs tabular-nums text-[var(--color-text-muted)]">
          {dayjs(row.completedAt).format('DD/MM/YYYY HH:mm')}
        </span>
      ),
    },
  ];

  const renderContent = () => {
    if (isLoading) {
      return <Skeleton active paragraph={{ rows: 6 }} />;
    }
    if (isError) {
      return (
        <Alert
          type="error"
          showIcon
          title="Không thể tải dữ liệu dẫn chứng KPI"
        />
      );
    }
    if (evidenceType === 'MANUAL') {
      return (
        <Empty description="KPI này được cập nhật thủ công bởi Quản lý / CEO." />
      );
    }

    const renderLinkedTasks = () => {
      if (evidenceType !== 'TASK_DRIVEN' || linkedTasks.length === 0) {
        return null;
      }
      return (
        <div className="mt-4 border-t border-[var(--color-divider)] pt-3">
          <Text className="mb-2 block text-xs font-semibold tracking-wider uppercase text-[var(--color-text-muted)]">
            Công việc gắn với KPI này (
            <span className="font-mono tabular-nums">{linkedTasks.length}</span>)
          </Text>
          <div className="divide-y divide-[var(--color-divider)]">
            {linkedTasks.map((linkedTask) => (
              <div
                key={linkedTask.id}
                className="flex items-center justify-between gap-2 py-2 text-xs"
              >
                <Link
                  href="/tasks"
                  className="truncate font-medium text-[var(--color-text)] hover:text-[var(--color-primary-700)]"
                >
                  {linkedTask.title}
                </Link>
                <Tag
                  className={`m-0 shrink-0 ${
                    linkedTask.status === 'COMPLETED'
                      ? 'skylux-status-valid'
                      : 'skylux-status-neutral'
                  }`}
                >
                  {linkedTask.status === 'COMPLETED' ? 'Hoàn thành' : linkedTask.status}
                </Tag>
              </div>
            ))}
          </div>
        </div>
      );
    };

    if (items.length === 0) {
      return (
        <>
          <Empty
            description={
              evidenceType === 'TASK_DRIVEN'
                ? 'Chưa có lượt bấm Hoàn tất hoặc công việc hoàn thành nào trong kỳ này.'
                : 'Chưa có hồ sơ hoặc dữ liệu phù hợp trong kỳ này.'
            }
          />
          {renderLinkedTasks()}
        </>
      );
    }

    const columns =
      evidenceType === 'CUSTOMERS'
        ? customerColumns
        : evidenceType === 'SUPPLIERS'
        ? supplierColumns
        : evidenceType === 'TASK_DRIVEN'
        ? completionColumns
        : dossierColumns;

    return (
      <>
        <Table
          dataSource={items as any[]}
          columns={columns as any[]}
          rowKey={(record) => `${record.kind}-${record.id}-${record.estimateId || ''}`}
          size="small"
          pagination={{
            current: meta?.page || page,
            pageSize: meta?.pageSize || pageSize,
            total: meta?.total || items.length,
            showSizeChanger: false,
            onChange: (nextPage) => setPageState({ targetId, page: nextPage }),
          }}
        />
        {renderLinkedTasks()}
      </>
    );
  };

  return (
    <Drawer
      title="Hồ sơ & dữ liệu dẫn chứng KPI"
      open={open}
      onClose={onClose}
      size="large"
    >
      {target && (
        <div className="mb-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-semibold text-[var(--color-text)]">
                  {getKpiMetricLabel(target.metricCode, target.metricMeta)}
                </span>
                {scopeBadges.map((badge) => (
                  <Tag key={badge.key} className="skylux-status-neutral m-0 text-[11px]">
                    {badge.label}
                  </Tag>
                ))}
                {(summary?.isLocked || kpi?.isLocked) && (
                  <Tag icon={<LockOutlined />} className="skylux-status-neutral m-0">
                    Đã chốt kỳ
                  </Tag>
                )}
              </div>
              <Text type="secondary" className="mt-1 block text-xs">
                {target.user?.fullName ? `${target.user.fullName} · ` : ''}
                {dayjs(target.periodStart).format('DD/MM/YYYY')} -{' '}
                {dayjs(target.periodEnd).format('DD/MM/YYYY')}
              </Text>
            </div>
            <div className="text-right font-mono tabular-nums">
              <div className="text-lg font-bold text-[var(--color-success)]">
                {formatKpiMetricValue(
                  target.metricCode,
                  summary?.isLocked || kpi?.isLocked
                    ? summary?.recordedActualValue ?? kpi?.actualValue ?? 0
                    : summary?.totalValue ?? kpi?.actualValue ?? 0,
                  target.metricMeta,
                )}
              </div>
              <div className="text-xs text-[var(--color-text-muted)]">
                Chỉ tiêu:{' '}
                {formatKpiMetricValue(
                  target.metricCode,
                  target.targetValue,
                  target.metricMeta,
                )}
                {summary ? ` · ${summary.totalCount} mục phù hợp` : ''}
              </div>
              {(summary?.isLocked || kpi?.isLocked) &&
                summary &&
                summary.totalValue !== summary.recordedActualValue && (
                  <div className="text-[11px] text-[var(--color-text-muted)]">
                    CRM hiện tại:{' '}
                    {formatKpiMetricValue(
                      target.metricCode,
                      summary.totalValue,
                      target.metricMeta,
                    )}
                  </div>
                )}
            </div>
          </div>
        </div>
      )}

      {renderContent()}
    </Drawer>
  );
}
