'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { Avatar, Empty, Grid, Table, Tag, Tooltip, Typography } from 'antd';
import { getDossierStatusMeta } from '@/lib/dossier-status-metadata';
import { UserContextForDelete } from '@/lib/dossier-delete-policy';
import { compactDate, formatDate } from '@/lib/formatters';
import { DossierItem } from '@/types/dossier';
import { getDisplayCode } from '@/lib/display-code';
import { DossierActiveRowActions } from './DossierRowActions';

const { Text } = Typography;

export interface DossierActiveTableProps {
  dossiers: DossierItem[];
  total: number;
  page: number;
  pageSize: number;
  isLoading: boolean;
  isOperator: boolean;
  isSales: boolean;
  deletingId: string | null;
  currentUser: UserContextForDelete | null | undefined;
  hasPermission?: (permission: string) => boolean;
  hasRole?: (role: string | string[]) => boolean;
  onPageChange: (nextPage: number, nextPageSize: number) => void;
  onDelete: (record: DossierItem) => Promise<boolean>;
  onOpenDangerModal: (record: DossierItem) => void;
}

export const DossierActiveTable: React.FC<DossierActiveTableProps> = ({
  dossiers,
  total,
  page,
  pageSize,
  isLoading,
  isOperator,
  isSales,
  deletingId,
  currentUser,
  hasPermission,
  hasRole,
  onPageChange,
  onDelete,
  onOpenDangerModal,
}) => {
  const screens = Grid.useBreakpoint();
  const pinActionsRight = screens.md !== false;

  const columns = useMemo(() => {
    const allColumns = [
      {
        title: 'Mã hồ sơ',
        dataIndex: 'displayCode',
        key: 'code',
        width: 205,
        render: (_: string, record: DossierItem) => {
          const displayCode = getDisplayCode(record);
          const businessLine =
            record.businessLineName || record.businessLine?.name;
          const marketType = record.marketTypeName || record.marketType?.name;
          const metaLabel = [businessLine, marketType]
            .filter(Boolean)
            .join(' · ');

          return (
            <div className="flex min-w-0 flex-col">
              <Link
                href={`/dossiers/${record.id}`}
                className="min-w-0 break-words [overflow-wrap:anywhere] font-semibold text-emerald-800 transition-colors hover:text-emerald-600 hover:underline"
                title={displayCode}
              >
                {displayCode}
              </Link>
              {metaLabel && (
                <span className="mt-0.5 truncate text-[11px] text-slate-500">
                  {metaLabel}
                </span>
              )}
            </div>
          );
        },
      },
      {
        title: 'Khách hàng',
        key: 'customer',
        width: 195,
        render: (_: unknown, record: DossierItem) => (
          <div className="flex min-w-0 flex-col">
            <Text
              strong
              className="max-w-full whitespace-normal break-words text-slate-800"
            >
              {record.customer?.displayName || 'Chưa liên kết khách hàng'}
            </Text>
            <Text
              type="secondary"
              className="max-w-full break-words text-xs"
            >
              {getDisplayCode(record.customer) || '-'}
            </Text>
          </div>
        ),
      },
      {
        title: 'Tuyến / Chương trình',
        key: 'route',
        width: 225,
        render: (_: unknown, record: DossierItem) => (
          <Tooltip title={record.route || record.name}>
            <Text className="block max-w-full whitespace-normal break-words text-slate-700">
              {record.route || record.name}
            </Text>
          </Tooltip>
        ),
      },
      {
        title: 'Lịch trình',
        dataIndex: 'startDate',
        key: 'startDate',
        width: 132,
        render: (value: string | undefined, record: DossierItem) => {
          const scheduleSubtitle = record.tourDuration
            ? record.tourDuration
            : record.endDate && record.endDate !== value
              ? `→ ${compactDate(record.endDate)}`
              : null;

          return (
            <div className="flex flex-col">
              <span className="whitespace-nowrap font-medium tabular-nums text-slate-800">
                {compactDate(value)}
              </span>
              {scheduleSubtitle && (
                <span className="mt-0.5 whitespace-nowrap text-[11px] text-slate-500">
                  {scheduleSubtitle}
                </span>
              )}
            </div>
          );
        },
      },
      {
        title: 'Sales phụ trách',
        key: 'sales',
        width: 165,
        render: (_: unknown, record: DossierItem) => (
          <div className="flex min-w-0 items-center gap-2">
            <Avatar size={26} className="shrink-0 text-xs">
              {record.salesUser?.fullName?.charAt(0)}
            </Avatar>
            <Text className="min-w-0 whitespace-normal [overflow-wrap:anywhere] text-slate-700">
              {record.salesUser?.fullName || '-'}
            </Text>
          </div>
        ),
      },
      {
        title: 'Trạng thái',
        dataIndex: 'status',
        key: 'status',
        width: 130,
        render: (value: string) => {
          const config = getDossierStatusMeta(value);
          return (
            <Tag className={`${config.className} whitespace-nowrap font-medium`}>
              {config.label}
            </Tag>
          );
        },
      },
      {
        title: 'Độ ưu tiên',
        dataIndex: 'priority',
        key: 'priority',
        width: 116,
        render: (value?: string) => {
          const map: Record<string, { label: string; className: string }> = {
            HIGH: { label: 'Cao', className: 'skylux-status-danger' },
            MEDIUM: { label: 'Trung bình', className: 'skylux-status-warning' },
            LOW: { label: 'Thấp', className: 'skylux-status-valid' },
          };
          const config = map[value || ''] || {
            label: value || '-',
            className: 'skylux-status-info',
          };
          return (
            <Tag className={`${config.className} whitespace-nowrap`}>
              {config.label}
            </Tag>
          );
        },
      },
      {
        title: 'Điều hành phụ trách',
        key: 'operator',
        width: 160,
        render: (_: unknown, record: DossierItem) => (
          <Text className="max-w-full whitespace-normal break-words text-slate-700">
            {record.operatorUser?.fullName || '-'}
          </Text>
        ),
      },
      {
        title: 'Cập nhật cuối',
        dataIndex: 'updatedAt',
        key: 'updatedAt',
        width: 145,
        render: (value?: string) => (
          <span className="whitespace-nowrap text-slate-500 tabular-nums">
            {formatDate(value)}
          </span>
        ),
      },
      {
        title: 'Thao tác',
        key: 'actions',
        width: 120,
        fixed: pinActionsRight ? ('right' as const) : undefined,
        align: 'center' as const,
        render: (_: unknown, record: DossierItem) => (
          <DossierActiveRowActions
            record={record}
            currentUser={currentUser}
            hasPermission={hasPermission}
            hasRole={hasRole}
            isDeleting={deletingId === record.id}
            onDelete={onDelete}
            onOpenDangerModal={onOpenDangerModal}
          />
        ),
      },
    ];

    return allColumns.filter((column) => {
      const key = column.key as string;
      if (isOperator && ['priority', 'operator'].includes(key)) return false;
      if (hasRole?.('CEO_ADMIN') && ['priority', 'operator'].includes(key)) return false;
      if (isSales && key === 'sales') return false;
      return true;
    });
  }, [
    isOperator,
    isSales,
    currentUser,
    hasPermission,
    hasRole,
    deletingId,
    onDelete,
    onOpenDangerModal,
    pinActionsRight,
  ]);

  const tableScrollX = useMemo(
    () =>
      columns.reduce(
        (sum, col) => sum + (typeof col.width === 'number' ? col.width : 140),
        0,
      ),
    [columns],
  );

  return (
    <Table
      dataSource={dossiers}
      columns={columns}
      rowKey="id"
      loading={isLoading}
      scroll={{ x: tableScrollX }}
      className={`${isOperator ? 'op-table' : 'skylux-table'} dossier-list-table`}
      locale={{
        emptyText: <Empty description="Chưa có hồ sơ nào trong hệ thống" />,
      }}
      pagination={{
        current: page,
        pageSize,
        total,
        responsive: true,
        showSizeChanger: true,
        pageSizeOptions: ['10', '20', '50'],
        showTotal: (t) =>
          `Hiển thị ${dossiers.length} trong tổng số ${t} hồ sơ`,
        onChange: onPageChange,
      }}
    />
  );
};
