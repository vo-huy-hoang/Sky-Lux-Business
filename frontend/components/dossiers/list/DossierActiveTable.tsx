'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { Avatar, Empty, Space, Table, Tag, Typography } from 'antd';
import { FileExcelOutlined } from '@ant-design/icons';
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
  deletingId,
  currentUser,
  hasPermission,
  hasRole,
  onPageChange,
  onDelete,
  onOpenDangerModal,
}) => {
  const columns = useMemo(() => {
    const allColumns = [
      {
        title: 'Mã hồ sơ',
        dataIndex: 'displayCode',
        key: 'code',
        width: 280,
        render: (_: string, record: DossierItem) => {
          const displayCode = getDisplayCode(record);
          return (
            <Link href={`/dossiers/${record.id}`}>
              <Space className="cursor-pointer whitespace-nowrap">
                <FileExcelOutlined className="text-(--color-primary-700)" />
                <span className="font-bold text-slate-900 hover:text-emerald-700 transition-colors">
                  {displayCode}
                </span>
              </Space>
            </Link>
          );
        },
      },
      {
        title: 'Sales phụ trách',
        key: 'sales',
        width: 188,
        render: (_: unknown, record: DossierItem) => (
          <Space size={8}>
            <Avatar size={28}>{record.salesUser?.fullName?.charAt(0)}</Avatar>
            <Text className="max-w-31 truncate">
              {record.salesUser?.fullName || '-'}
            </Text>
          </Space>
        ),
      },
      {
        title: 'Khách hàng',
        key: 'customer',
        width: 220,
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
        title: 'Tuyến/Chương trình',
        key: 'route',
        render: (_: unknown, record: DossierItem) => (
          <div className="flex flex-col">
            <Text>{record.route || record.name}</Text>
            <Text type="secondary" className="text-xs">
              {record.name}
            </Text>
          </div>
        ),
      },
      {
        title: 'Ngày đi',
        dataIndex: 'startDate',
        key: 'startDate',
        width: 125,
        render: compactDate,
      },
      {
        title: 'Trạng thái',
        dataIndex: 'status',
        key: 'status',
        width: 130,
        render: (value: string) => {
          const config = getDossierStatusMeta(value);
          return <Tag className={config.className}>{config.label}</Tag>;
        },
      },
      {
        title: 'Độ ưu tiên',
        dataIndex: 'priority',
        key: 'priority',
        width: 120,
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
          return <Tag className={config.className}>{config.label}</Tag>;
        },
      },
      {
        title: 'Điều hành phụ trách',
        key: 'operator',
        width: 180,
        render: (_: unknown, record: DossierItem) =>
          record.operatorUser?.fullName || '-',
      },
      {
        title: 'Cập nhật cuối',
        dataIndex: 'updatedAt',
        key: 'updatedAt',
        width: 155,
        render: formatDate,
      },
      {
        title: 'Thao tác',
        key: 'actions',
        width: 195,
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

    return isOperator
      ? allColumns.filter(
          (column) => !['priority', 'operator'].includes(column.key as string),
        )
      : allColumns;
  }, [
    isOperator,
    currentUser,
    hasPermission,
    hasRole,
    deletingId,
    onDelete,
    onOpenDangerModal,
  ]);

  return (
    <Table
      dataSource={dossiers}
      columns={columns}
      rowKey="id"
      loading={isLoading}
      className={isOperator ? 'op-table' : 'skylux-table'}
      locale={{
        emptyText: <Empty description="Chưa có hồ sơ nào trong hệ thống" />,
      }}
      scroll={{ x: 1425 }}
      pagination={{
        current: page,
        pageSize,
        total,
        showSizeChanger: true,
        pageSizeOptions: ['10', '20', '50'],
        showTotal: (t) =>
          `Hiển thị ${dossiers.length} trong tổng số ${t} hồ sơ`,
        onChange: onPageChange,
      }}
    />
  );
};
