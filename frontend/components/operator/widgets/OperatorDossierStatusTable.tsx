'use client';

import React from 'react';
import Link from 'next/link';
import { Card, Table, Tag, Typography } from 'antd';
import { RightOutlined } from '@ant-design/icons';
import { DossierItem } from '@/types/dossier';
import { getDisplayCode } from '@/lib/display-code';
import { getDossierStatusMeta } from '@/lib/dossier-status-metadata';
import { formatDate } from '@/lib/formatters';

const { Text } = Typography;

function getStatus(status?: string) {
  return getDossierStatusMeta(status);
}

interface OperatorDossierStatusTableProps {
  recentDossiers: DossierItem[];
  loading: boolean;
}

export default function OperatorDossierStatusTable({
  recentDossiers,
  loading,
}: OperatorDossierStatusTableProps) {
  const dossierColumns = [
    {
      title: 'Mã hồ sơ',
      dataIndex: 'displayCode',
      key: 'code',
      width: 280,
      render: (_: unknown, record: DossierItem) => (
        <Link href={`/dossiers/${record.id}`}>
          <Text strong className="text-[var(--color-primary-900)] hover:underline whitespace-nowrap">
            {getDisplayCode(record)}
          </Text>
        </Link>
      ),
    },
    {
      title: 'Sales phụ trách',
      key: 'sales',
      width: 160,
      render: (_: unknown, record: DossierItem) => record.salesUser?.fullName || '-',
    },
    {
      title: 'Khách hàng',
      key: 'customer',
      width: 180,
      render: (_: unknown, record: DossierItem) =>
        record.customer?.displayName || 'Chưa liên kết khách hàng',
    },
    {
      title: 'Khởi hành',
      dataIndex: 'startDate',
      key: 'startDate',
      width: 120,
      render: (value?: string) => formatDate(value),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      width: 130,
      render: (value: string) => (
        <Tag className={getStatus(value).className}>{getStatus(value).label}</Tag>
      ),
    },
  ];

  return (
    <Card
      className="op-card"
      title={
        <h2 className="text-[15px] font-bold text-slate-900 m-0 leading-normal">
          Hồ sơ gần đây
        </h2>
      }
      extra={
        <Link href="/dossiers">
          Xem tất cả <RightOutlined />
        </Link>
      }
    >
      <Table
        className="op-table"
        size="small"
        rowKey="id"
        dataSource={recentDossiers}
        columns={dossierColumns}
        loading={loading}
        pagination={false}
        scroll={{ x: 920 }}
      />
    </Card>
  );
}
