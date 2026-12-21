'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Button,
  Card,
  Col,
  Empty,
  Input,
  Row,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowRightOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  EyeOutlined,
  FileDoneOutlined,
  SearchOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { estimatesService } from '@/services/estimates.service';
import { EstimateItem, EstimateStatus } from '@/types/estimate';
import { themeTokens } from '@/lib/theme/tokens.config';
import { queryKeys } from '@/lib/query-keys';
import { formatCurrency } from '@/lib/financial-calculations';
import { getDisplayCode } from '@/lib/display-code';
import { ExecutiveApprovalModal } from './components';


const { Text } = Typography;

function money(value?: number) {
  return formatCurrency(value);
}

function dateTime(value?: string) {
  if (!value) return '-';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value));
}

function waitingTime(value?: string) {
  if (!value) return 'Chưa có thời điểm gửi';
  const hours = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 3_600_000));
  if (hours >= 24) return `Đã chờ ${Math.floor(hours / 24)} ngày ${hours % 24} giờ`;
  return `Đã chờ ${hours} giờ`;
}

export default function ApprovalsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string>('ALL');
  const [selectedEstimateForApproval, setSelectedEstimateForApproval] =
    useState<EstimateItem | null>(null);

  const submittedQuery = useQuery({
    queryKey: queryKeys.approvals.submitted({ status: EstimateStatus.SUBMITTED }),
    queryFn: ({ signal }) =>
      estimatesService.getEstimates(
        { page: 1, limit: 100, status: EstimateStatus.SUBMITTED },
        { signal },
      ),
  });
  const reviewingQuery = useQuery({
    queryKey: queryKeys.approvals.reviewing({ status: EstimateStatus.IN_REVIEW }),
    queryFn: ({ signal }) =>
      estimatesService.getEstimates(
        { page: 1, limit: 100, status: EstimateStatus.IN_REVIEW },
        { signal },
      ),
  });

  const estimates = useMemo(() => {
    const all = [...(submittedQuery.data?.data || []), ...(reviewingQuery.data?.data || [])];
    return all
      .filter((item) => status === 'ALL' || item.status === status)
      .filter((item) => {
        const keyword = search.trim().toLocaleLowerCase('vi-VN');
        if (!keyword) return true;
        return [
          getDisplayCode(item.dossier),
          item.dossier?.code,
          item.dossier?.customer?.displayName,
          item.dossier?.name,
          item.dossier?.route,
          item.note,
        ]
          .filter(Boolean)
          .some((value) => String(value).toLocaleLowerCase('vi-VN').includes(keyword));
      })
      .sort((a, b) => new Date(a.submittedAt || a.createdAt).getTime() - new Date(b.submittedAt || b.createdAt).getTime());
  }, [reviewingQuery.data?.data, search, status, submittedQuery.data?.data]);

  const getFinancial = (estimate: EstimateItem) => {
    const revenue = Number(estimate.totalRevenue || 0);
    const cost = Number(estimate.totalCost || 0);
    const profit = Number(
      estimate.totalProfit !== undefined
        ? estimate.totalProfit
        : revenue - cost,
    );
    return { revenue, cost, profit };
  };

  const columns = [
    {
      title: 'Mã hồ sơ', width: 135,
      render: (_: unknown, item: EstimateItem) => (
        <Link href={`/dossiers/${item.dossierId}`} className="font-semibold text-[var(--color-primary-700)]">
          {getDisplayCode(item.dossier) || item.dossierId.slice(0, 8)}
        </Link>
      ),
    },
    { title: 'Hồ sơ / Chương trình', render: (_: unknown, item: EstimateItem) => (
      <div><div className="font-semibold">{item.dossier?.name || 'Hồ sơ chưa có tên'}</div><div className="mt-0.5 text-xs text-[var(--color-text-muted)]">{item.dossier?.route || '-'}</div></div>
    ) },
    { title: 'Phiên bản', dataIndex: 'versionNo', width: 88, align: 'center' as const, render: (value: number) => `V${value}` },
    { title: 'Ngày gửi duyệt', dataIndex: 'submittedAt', width: 158, render: (value?: string, item?: EstimateItem) => dateTime(value || item?.createdAt) },
    { title: 'Doanh thu dự toán', width: 158, align: 'right' as const, render: (_: unknown, item: EstimateItem) => money(getFinancial(item).revenue) },
    { title: 'Lợi nhuận', width: 150, align: 'right' as const, render: (_: unknown, item: EstimateItem) => {
      const value = getFinancial(item).profit;
      return <Text strong style={{ color: value >= 0 ? themeTokens.semantic.success.main : themeTokens.semantic.danger.main }}>{money(value)}</Text>;
    } },
    { title: 'Tình trạng', dataIndex: 'status', width: 128, render: (value: EstimateStatus) => (
      <Tag className={value === EstimateStatus.IN_REVIEW ? 'skylux-status-warning' : 'skylux-status-purple'}>
        {value === EstimateStatus.IN_REVIEW ? 'Đang xem xét' : 'Chờ duyệt'}
      </Tag>
    ) },
    { title: 'Thao tác', width: 190, fixed: 'right' as const, render: (_: unknown, item: EstimateItem) => (
      <Space size="small">
        <Button
          size="small"
          type="primary"
          icon={<CheckCircleOutlined />}
          className="skylux-primary-button font-medium"
          onClick={() => setSelectedEstimateForApproval(item)}
        >
          Duyệt nhanh
        </Button>
        <Link href={`/dossiers/${item.dossierId}`}>
          <Button size="small" icon={<EyeOutlined />} className="skylux-outline-button">
            Xem
          </Button>
        </Link>
      </Space>
    ) },
  ];

  const isLoading = submittedQuery.isLoading || reviewingQuery.isLoading;
  const submittedCount = submittedQuery.data?.meta?.total || 0;
  const reviewingCount = reviewingQuery.data?.meta?.total || 0;

  return (
    <div className="ceo-approvals-page space-y-4">
      <div className="ceo-toolbar grid-cols-1 md:grid-cols-[minmax(240px,1fr)_220px_auto]">
        <Input value={search} onChange={(event) => setSearch(event.target.value)} prefix={<SearchOutlined />} placeholder="Tìm mã hồ sơ, chương trình..." allowClear aria-label="Tìm hồ sơ chờ duyệt" />
        <Select value={status} onChange={setStatus} aria-label="Lọc trạng thái" options={[
          { label: 'Tất cả trạng thái', value: 'ALL' },
          { label: 'Chờ duyệt', value: EstimateStatus.SUBMITTED },
          { label: 'Đang xem xét', value: EstimateStatus.IN_REVIEW },
        ]} />
        <Button onClick={() => { submittedQuery.refetch(); reviewingQuery.refetch(); }}>Làm mới dữ liệu</Button>
      </div>

      <Row gutter={[12, 12]}>
        <Col xs={24} sm={12} xl={6}><Card className="ceo-card ceo-metric-card"><div className="flex items-center gap-4"><span className="ceo-metric-icon bg-[var(--color-gold-soft)] text-[var(--color-gold-strong)]"><ClockCircleOutlined /></span><div><Text type="secondary">Chờ duyệt</Text><div className="text-2xl font-bold">{isLoading ? <Skeleton.Input active size="small" /> : submittedCount}</div><Text className="text-xs text-[var(--color-text-muted)]">Hồ sơ cần thẩm định</Text></div></div></Card></Col>
        <Col xs={24} sm={12} xl={6}><Card className="ceo-card ceo-metric-card"><div className="flex items-center gap-4"><span className="ceo-metric-icon bg-[var(--color-info-soft)] text-[var(--color-info)]"><FileDoneOutlined /></span><div><Text type="secondary">Đang xem xét</Text><div className="text-2xl font-bold">{isLoading ? <Skeleton.Input active size="small" /> : reviewingCount}</div><Text className="text-xs text-[var(--color-text-muted)]">Đã được tiếp nhận</Text></div></div></Card></Col>
        <Col xs={24} sm={12} xl={6}><Card className="ceo-card ceo-metric-card"><div className="flex items-center gap-4"><span className="ceo-metric-icon bg-[var(--color-primary-soft)] text-[var(--color-primary-600)]"><FileDoneOutlined /></span><div><Text type="secondary">Tổng hàng hiển thị</Text><div className="text-2xl font-bold">{isLoading ? <Skeleton.Input active size="small" /> : estimates.length}</div><Text className="text-xs text-[var(--color-text-muted)]">Theo bộ lọc hiện tại</Text></div></div></Card></Col>
        <Col xs={24} sm={12} xl={6}><Card className="ceo-card ceo-metric-card"><div className="flex items-center gap-4"><span className="ceo-metric-icon bg-[var(--color-purple-soft)] text-[var(--color-purple)]"><WarningOutlined /></span><div><Text type="secondary">Quá hạn SLA</Text><div className="text-2xl font-bold text-[var(--color-text-soft)]">-</div><Text className="text-xs text-[var(--color-text-muted)]">Chưa thiết lập cảnh báo SLA</Text></div></div></Card></Col>
      </Row>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="ceo-card" title="Danh sách hồ sơ chờ duyệt">
          <Table rowKey="id" dataSource={estimates} columns={columns} loading={isLoading} className="ceo-table" scroll={{ x: 1160 }} pagination={{ pageSize: 10, showSizeChanger: true }} locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Tuyệt vời! Hiện không có hồ sơ nào đang chờ duyệt" /> }} />
        </Card>
        <Card className="ceo-card" title="Xử lý ưu tiên">
          {isLoading ? <Skeleton active /> : estimates.length ? (
            <div className="space-y-2">
              {estimates.slice(0, 5).map((item) => (
                <Link key={item.id} href={`/dossiers/${item.dossierId}`} className="block rounded-md border border-[var(--color-divider)] p-3 transition-colors hover:border-[var(--color-primary-700)]">
                  <div className="flex items-start justify-between gap-3"><Text strong>{getDisplayCode(item.dossier) || item.dossierId.slice(0, 8)}</Text><ArrowLink /></div>
                  <div className="mt-1 truncate text-xs text-[var(--color-text-muted)]">{item.dossier?.name || item.dossier?.route || 'Hồ sơ dự toán'}</div>
                  <div className="mt-2 text-xs font-semibold text-[var(--color-warning)]">{waitingTime(item.submittedAt || item.createdAt)}</div>
                </Link>
              ))}
            </div>
          ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có hồ sơ ưu tiên" />}
        </Card>
      </div>

      <ExecutiveApprovalModal
        open={!!selectedEstimateForApproval}
        estimate={selectedEstimateForApproval}
        onClose={() => setSelectedEstimateForApproval(null)}
        onSuccess={() => {
          submittedQuery.refetch();
          reviewingQuery.refetch();
        }}
      />
    </div>
  );
}

function ArrowLink() {
  return <ArrowRightOutlined aria-hidden className="text-[var(--color-primary-700)]" />;
}
