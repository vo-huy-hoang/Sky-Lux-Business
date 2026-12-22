'use client';

import React, { useMemo } from 'react';
import { Avatar, Empty, Space, Table, Tag, Tooltip, Typography } from 'antd';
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
  const columns = useMemo(
    () => [
      {
        title: 'Mã hồ sơ',
        dataIndex: 'displayCode',
        key: 'code',
        width: 200,
        render: (_: unknown, record: DossierItem) => (
          <Space className="max-w-full flex-wrap whitespace-normal font-mono font-bold text-slate-700">
            <FileExcelOutlined className="text-slate-400" />
            <span className="min-w-0 break-all">{getDisplayCode(record)}</span>
          </Space>
        ),
      },
      {
        title: 'Tên tour / Tuyến đường',
        key: 'nameRoute',
        render: (_: unknown, record: DossierItem) => (
          <div className="flex flex-col">
            <Text strong className="text-slate-900">
              {record.name}
            </Text>
            <Text type="secondary" className="text-xs">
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
          <div className="flex flex-col">
            <Text strong>
              {record.customer?.displayName || 'Chưa liên kết khách hàng'}
            </Text>
            <Text type="secondary" className="text-xs">
              {getDisplayCode(record.customer) || '-'}
            </Text>
          </div>
        ),
      },
      {
        title: 'Trạng thái trước xóa',
        dataIndex: 'status',
        key: 'status',
        width: 140,
        render: (value: string) => {
          const config = getDossierStatusMeta(value);
          return <Tag className={config.className}>{config.label}</Tag>;
        },
      },
      {
        title: 'Người thực hiện xóa',
        key: 'deleter',
        width: 180,
        render: (_: unknown, record: DossierItem) => (
          <Space size={8}>
            <Avatar size={26} className="bg-slate-200 text-slate-700">
              {(
                record.deletedByUser?.fullName ||
                record.salesUser?.fullName ||
                '?'
              ).charAt(0)}
            </Avatar>
            <div className="flex flex-col">
              <Text className="text-xs font-medium">
                {record.deletedByUser?.fullName ||
                  record.salesUser?.fullName ||
                  'Hệ thống'}
              </Text>
              {record.deletedByUser?.email && (
                <Text
                  type="secondary"
                  className="text-[11px] truncate max-w-[140px]"
                >
                  {record.deletedByUser.email}
                </Text>
              )}
            </div>
          </Space>
        ),
      },
      {
        title: 'Ngày xóa',
        dataIndex: 'deletedAt',
        key: 'deletedAt',
        width: 155,
        render: formatDate,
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
              className="text-xs text-slate-600 italic max-w-[190px] block"
            >
              {reason || 'Không ghi nhận lý do'}
            </Text>
          </Tooltip>
        ),
      },
      {
        title: 'Thao tác',
        key: 'actions',
        width: 195,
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
      currentUser,
      hasPermission,
      hasRole,
      restoringId,
      purgingId,
      onRestore,
      onOpenPurgeModal,
    ],
  );

  return (
    <Table
      dataSource={dossiers}
      columns={columns}
      rowKey="id"
      loading={isLoading}
      className={isOperator ? 'op-table' : 'skylux-table'}
      locale={{
        emptyText: (
          <Empty description="Thùng rác đang trống. Chưa có hồ sơ nào bị xóa." />
        ),
      }}
      scroll={{ x: 1300 }}
      pagination={{
        current: page,
        pageSize,
        total,
        showSizeChanger: true,
        pageSizeOptions: ['10', '20', '50'],
        showTotal: (t) =>
          `Hiển thị ${dossiers.length} trong tổng số ${t} hồ sơ đã xóa`,
        onChange: onPageChange,
      }}
    />
  );
};
