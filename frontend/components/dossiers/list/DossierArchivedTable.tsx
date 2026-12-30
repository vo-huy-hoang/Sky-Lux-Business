'use client';

import React, { useMemo } from 'react';
import { Avatar, Empty, Grid, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { FileExcelOutlined } from '@ant-design/icons';
import { getDossierStatusMeta } from '@/lib/dossier-status-metadata';
import { UserContextForDelete } from '@/lib/dossier-delete-policy';
import { formatDate } from '@/lib/formatters';
import { DossierItem } from '@/types/dossier';
import { getDisplayCode } from '@/lib/display-code';
import { DossierArchivedRowActions } from './DossierRowActions';

const { Text } = Typography;

export interface DossierArchivedTableProps {
  dossiers: DossierItem[];
  total: number;
  page: number;
  pageSize: number;
  isLoading: boolean;
  isOperator: boolean;
  restoringId: string | null;
  purgingId: string | null;
  currentUser: UserContextForDelete | null | undefined;
  hasPermission?: (permission: string) => boolean;
  hasRole?: (role: string | string[]) => boolean;
  onPageChange: (nextPage: number, nextPageSize: number) => void;
  onRestore: (record: DossierItem) => Promise<boolean>;
  onOpenPurgeModal: (record: DossierItem) => void;
}

export const DossierArchivedTable: React.FC<DossierArchivedTableProps> = ({
  dossiers,
  total,
  page,
  pageSize,
  isLoading,
  isOperator,
  restoringId,
  purgingId,
  currentUser,
  hasPermission,
  hasRole,
  onPageChange,
  onRestore,
  onOpenPurgeModal,
}) => {
  const screens = Grid.useBreakpoint();
  const pinActionsRight = screens.md !== false;

  const columns = useMemo(
    () => [
      {
        title: 'Mã hồ sơ',
        dataIndex: 'displayCode',
        key: 'code',
        width: 205,
        render: (_: unknown, record: DossierItem) => (
          <Space size={6} className="max-w-full whitespace-normal font-mono font-bold text-slate-700">
            <FileExcelOutlined className="shrink-0 text-slate-400" />
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">{getDisplayCode(record)}</span>
          </Space>
        ),
      },
      {
        title: 'Tên tour / Tuyến đường',
        key: 'nameRoute',
        width: 230,
        render: (_: unknown, record: DossierItem) => (
          <div className="flex min-w-0 flex-col">
            <Text strong className="max-w-full whitespace-normal break-words text-slate-900">
              {record.name}
            </Text>
            <Text type="secondary" className="max-w-full whitespace-normal break-words text-xs">
              {record.route || 'Chưa cập nhật tuyến'}
            </Text>
          </div>
        ),
      },
      {
        title: 'Khách hàng',
        key: 'customer',
        width: 200,
        render: (_: unknown, record: DossierItem) => (
          <div className="flex min-w-0 flex-col">
            <Text strong className="max-w-full whitespace-normal break-words">
              {record.customer?.displayName || 'Chưa liên kết khách hàng'}
            </Text>
            <Text type="secondary" className="max-w-full break-words text-xs">
              {getDisplayCode(record.customer) || '-'}
            </Text>
          </div>
        ),
      },
      {
        title: 'Trạng thái trước xóa',
        dataIndex: 'status',
        key: 'status',
        width: 148,
        render: (value: string) => {
          const config = getDossierStatusMeta(value);
          return <Tag className={`${config.className} whitespace-nowrap`}>{config.label}</Tag>;
        },
      },
      {
        title: 'Người thực hiện xóa',
        key: 'deleter',
        width: 190,
        render: (_: unknown, record: DossierItem) => (
          <div className="flex min-w-0 items-center gap-2">
            <Avatar size={26} className="shrink-0 bg-slate-200 text-slate-700">
              {(
                record.deletedByUser?.fullName ||
                record.salesUser?.fullName ||
                '?'
              ).charAt(0)}
            </Avatar>
            <div className="flex min-w-0 flex-col">
              <Text className="max-w-full truncate text-xs font-medium">
                {record.deletedByUser?.fullName ||
                  record.salesUser?.fullName ||
                  'Hệ thống'}
              </Text>
              {record.deletedByUser?.email && (
                <Text
                  type="secondary"
                  className="max-w-full truncate text-[11px]"
                >
                  {record.deletedByUser.email}
                </Text>
              )}
            </div>
          </div>
        ),
      },
      {
        title: 'Ngày xóa',
        dataIndex: 'deletedAt',
        key: 'deletedAt',
        width: 155,
        render: (value?: string) => (
          <span className="whitespace-nowrap tabular-nums">
            {formatDate(value)}
          </span>
        ),
      },
      {
        title: 'Lý do xóa',
        dataIndex: 'deletionReason',
        key: 'deletionReason',
        width: 200,
        render: (reason?: string) => (
          <Tooltip title={reason || 'Không ghi nhận lý do'}>
            <Text
              ellipsis
              className="block max-w-full text-xs text-slate-600 italic"
            >
              {reason || 'Không ghi nhận lý do'}
            </Text>
          </Tooltip>
        ),
      },
      {
        title: 'Thao tác',
        key: 'actions',
        width: 212,
        fixed: pinActionsRight ? ('right' as const) : undefined,
        render: (_: unknown, record: DossierItem) => (
          <DossierArchivedRowActions
            record={record}
            currentUser={currentUser}
            hasPermission={hasPermission}
            hasRole={hasRole}
            isRestoring={restoringId === record.id}
            isPurging={purgingId === record.id}
            onRestore={onRestore}
            onOpenPurgeModal={onOpenPurgeModal}
          />
        ),
      },
    ],
    [
      pinActionsRight,
      currentUser,
      hasPermission,
      hasRole,
      restoringId,
      purgingId,
      onRestore,
      onOpenPurgeModal,
    ],
  );

  const tableScrollX = useMemo(
    () =>
      columns.reduce(
        (sum, col) => sum + (typeof col.width === 'number' ? col.width : 160),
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
      className={`${isOperator ? 'op-table' : 'skylux-table'} dossier-list-table`}
      locale={{
        emptyText: (
          <Empty description="Thùng rác đang trống. Chưa có hồ sơ nào bị xóa." />
        ),
      }}
      scroll={{ x: tableScrollX }}
      pagination={{
        current: page,
        pageSize,
        total,
        responsive: true,
        showSizeChanger: true,
        pageSizeOptions: ['10', '20', '50'],
        showTotal: (t) =>
          `Hiển thị ${dossiers.length} trong tổng số ${t} hồ sơ đã xóa`,
        onChange: onPageChange,
      }}
    />
  );
};
