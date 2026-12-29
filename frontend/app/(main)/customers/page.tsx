'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  App,
  Avatar,
  Button,
  Card,
  Empty,
  Input,
  Popconfirm,
  Result,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  CalendarOutlined,
  DeleteOutlined,
  EyeOutlined,
  HistoryOutlined,
  ReloadOutlined,
  SearchOutlined,
  StarFilled,
  TeamOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customersService } from '@/services/customers.service';
import { CustomerItem, CustomerType, CustomerTypeGroup } from '@/types/customer';
import {
  CUSTOMER_TYPE_FILTER_OPTIONS,
  getCustomerTypeLabel,
  getCustomerTypeTagClassName,
  isCorporateCustomerType,
} from '@/lib/customer-classification';
import { themeTokens } from '@/lib/theme/tokens.config';
import { formatDateOnly, formatDateTime } from '@/lib/formatters';
import { getDisplayCode } from '@/lib/display-code';
import { queryKeys } from '@/lib/query-keys';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useRouter } from 'next/navigation';
import { useDebounce } from '@/hooks/use-debounce';
import { PartnerDirectorySwitcher } from '@/components/common/PartnerDirectorySwitcher';
import { TrashEntityArchiveSwitcher } from '@/components/trash/TrashEntityArchiveSwitcher';
import {
  extractSafeCustomerErrorMessage,
  resolveCustomerDirectoryViewState,
} from './directory-state';

const { Text } = Typography;

const SupplierManagementContent = dynamic(
  () => import('../suppliers/components/SupplierManagementContent').then((module) => module.SupplierManagementContent),
  { ssr: false, loading: () => <Skeleton active paragraph={{ rows: 6 }} /> },
);

function initials(name?: string) {
  if (!name) return 'KH';
  return name
    .split(' ')
    .filter(Boolean)
    .slice(-2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}



export default function CustomersPage() {
  const { message } = App.useApp();
  const router = useRouter();
  const isCeoAdmin = useAuthStore((state) => state.isExecutiveAdmin());
  const isOperator = useAuthStore((state) => state.isOperator());
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const canViewAllCustomers =
    isCeoAdmin ||
    isOperator ||
    hasPermission('customer.view.all') ||
    hasPermission('customer.manage.all');
  const canDeleteCustomer = hasPermission('customer.delete');
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 350);
  const [customerTypeGroup, setCustomerTypeGroup] = useState<CustomerTypeGroup | undefined>();
  const [status, setStatus] = useState<string | undefined>();
  const [activeDirectoryTab, setActiveDirectoryTab] = useState<'customers' | 'suppliers'>('customers');
  const [customerListMode, setCustomerListMode] = useState<'active' | 'archived'>('active');

  const listParams = {
    page,
    limit: pageSize,
    search: debouncedSearch || undefined,
    customerTypeGroup,
    status,
  };

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: queryKeys.customers.list(listParams),
    queryFn: ({ signal }) => customersService.getCustomers(listParams, { signal }),
    enabled: activeDirectoryTab === 'customers' && customerListMode === 'active',
  });

  const serverSummary = data?.meta?.summary;
  const hasActiveFilters = Boolean(
    debouncedSearch || customerTypeGroup || status,
  );
  const resolvedCustomerTotal = isError
    ? null
    : typeof serverSummary?.total === 'number'
      ? serverSummary.total
      : !hasActiveFilters && !isLoading && typeof data?.meta?.total === 'number'
        ? data.meta.total
        : isLoading
          ? null
          : undefined;

  const deleteMutation = useMutation({
    mutationFn: (id: string) => customersService.deleteCustomer(id),
    onSuccess: () => {
      message.success('Đã xóa khách hàng');
      queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.trash.all });
    },
    onError: (err: any) => {
      message.error(err?.response?.data?.message || 'Không thể xóa khách hàng');
    },
  });


  const handleViewDetail = (id: string) => {
    router.push(`/customers/${id}`);
  };

  const customers = data?.data || [];

  const viewState = resolveCustomerDirectoryViewState({
    isLoading,
    isError,
    items: customers,
  });

  const errorMessage = useMemo(
    () => (isError ? extractSafeCustomerErrorMessage(error) : ''),
    [isError, error],
  );

  const columns = [
    {
      title: 'Mã KH',
      dataIndex: 'displayCode',
      key: 'code',
      width: 180,
      render: (_: string, record: CustomerItem) => (
        <span
          onClick={() => handleViewDetail(record.id)}
          title={getDisplayCode(record)}
          className="block max-w-full truncate whitespace-nowrap font-bold text-slate-900 hover:text-emerald-700 cursor-pointer transition-colors"
        >
          {getDisplayCode(record)}
        </span>
      ),
    },
    {
      title: 'Khách hàng',
      dataIndex: 'displayName',
      key: 'displayName',
      render: (text: string, record: CustomerItem) => {
        const isCorporate = isCorporateCustomerType(record.customerType);
        return (
          <div
            onClick={() => handleViewDetail(record.id)}
            className="flex items-center gap-3 cursor-pointer group"
          >
            <Avatar
              size={34}
              style={{
                background: isCorporate ? themeTokens.semantic.info.soft : themeTokens.brand.primary.soft,
                color: isCorporate ? themeTokens.semantic.info.main : themeTokens.brand.primary[700],
                fontWeight: 700,
              }}
              icon={isCorporate ? <TeamOutlined /> : undefined}
            >
              {isCorporate ? undefined : initials(text)}
            </Avatar>
            <Space orientation="vertical" size={0}>
              <span className="font-bold text-slate-900 group-hover:text-emerald-700 transition-colors">
                {text}
              </span>
              <Text type="secondary" className="text-xs">
                {record.email || record.address || '-'}
              </Text>
              {record.recentlyPurgedDossiers && (
                <div className="mt-1 flex flex-col items-start">
                  <Tag className="skylux-status-warning mb-0">
                    <HistoryOutlined /> Đã xóa{' '}
                    {record.recentlyPurgedDossiers.count} hồ sơ
                  </Tag>
                  <Text
                    type="secondary"
                    className="max-w-[280px] truncate text-xs"
                    title={`${record.recentlyPurgedDossiers.latestCode} · ${formatDateTime(record.recentlyPurgedDossiers.latestDeletedAt)}`}
                  >
                    {record.recentlyPurgedDossiers.latestCode} ·{' '}
                    {formatDateTime(record.recentlyPurgedDossiers.latestDeletedAt)}
                  </Text>
                </div>
              )}
            </Space>
          </div>
        );
      },
    },
    {
      title: 'Loại',
      dataIndex: 'customerType',
      key: 'customerType',
      width: 135,
      render: (type: CustomerType) => (
        <Tag className={getCustomerTypeTagClassName(type)}>
          {getCustomerTypeLabel(type)}
        </Tag>
      ),
    },
    {
      title: 'Người liên hệ chính',
      key: 'primaryContact',
      render: (_: unknown, record: CustomerItem) => {
        const primary = record.contacts?.find((contact) => contact.isPrimary) || record.contacts?.[0];
        if (!primary) return <Text type="secondary">-</Text>;
        return (
          <div className="flex flex-col">
            <Space size={6}>
              <Text>{primary.name}</Text>
              {primary.isPrimary && <StarFilled style={{ color: themeTokens.brand.gold.main, fontSize: 12 }} />}
            </Space>
            <Text type="secondary" className="text-xs">
              {primary.position || primary.phone || '-'}
            </Text>
          </div>
        );
      },
    },
    {
      title: 'Điện thoại',
      dataIndex: 'phone',
      key: 'phone',
      width: 150,
      render: (phone?: string) => phone || '-',
    },
    {
      title: 'Ngày sinh',
      dataIndex: 'dateOfBirth',
      key: 'dateOfBirth',
      width: 120,
      render: (dateOfBirth?: string) => (
        <span className="inline-flex items-center gap-1.5">
          <CalendarOutlined className="text-slate-400" />
          {formatDateOnly(dateOfBirth)}
        </span>
      ),
    },
    {
      title: 'Hồ sơ',
      key: 'dossiers',
      width: 95,
      render: (_: unknown, record: CustomerItem) => (
        <Tag className="skylux-status-valid">{record.dossierCount || 0}</Tag>
      ),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      width: 135,
      render: (value: string) => (
        <Tag className={value === 'ACTIVE' ? 'skylux-status-valid' : 'skylux-status-info'}>
          {value === 'ACTIVE' ? 'Đang chăm sóc' : value}
        </Tag>
      ),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 135,
      render: (_: unknown, record: CustomerItem) => (
        <Space size="small">
          <Button
            icon={<EyeOutlined />}
            size="small"
            aria-label="Xem chi tiết khách hàng"
            onClick={() => handleViewDetail(record.id)}
          />
          {canDeleteCustomer && (
            <Popconfirm
              title="Xóa khách hàng"
              description="Bạn có chắc chắn muốn xóa khách hàng này?"
              onConfirm={() => deleteMutation.mutate(record.id)}
              okText="Xóa"
              cancelText="Hủy"
              okButtonProps={{ danger: true }}
            >
              <Button
                danger
                icon={<DeleteOutlined />}
                size="small"
                aria-label="Xóa khách hàng"
                loading={deleteMutation.isPending}
              />
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div className="partner-directory-page space-y-5">
      {isCeoAdmin && (
        <PartnerDirectorySwitcher
          activeTab={activeDirectoryTab}
          onChange={setActiveDirectoryTab}
          customerTotal={resolvedCustomerTotal}
        />
      )}

      {activeDirectoryTab === 'suppliers' && isCeoAdmin ? (
        <SupplierManagementContent />
      ) : (
        <TrashEntityArchiveSwitcher
          entity="customers"
          activeLabel="Khách hàng hoạt động"
          activeCount={data?.meta?.total}
          mode={customerListMode}
          onModeChange={setCustomerListMode}
          activeContent={
            <>
      <Card className="skylux-card">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_220px_220px_auto_auto]">
          <Input
            placeholder="Tìm kiếm theo mã, tên, SĐT, email..."
            prefix={<SearchOutlined />}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            allowClear
          />
          <Select
            placeholder="Loại khách hàng"
            aria-label="Loại khách hàng"
            value={customerTypeGroup}
            onChange={(value) => {
              setCustomerTypeGroup(value);
              setPage(1);
            }}
            allowClear
            options={[...CUSTOMER_TYPE_FILTER_OPTIONS]}
          />
          <Select
            placeholder="Trạng thái"
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            allowClear
            options={[
              { label: 'Hoạt động', value: 'ACTIVE' },
              { label: 'Ngừng hoạt động', value: 'INACTIVE' },
            ]}
          />
          <Button
            icon={<ReloadOutlined />}
            onClick={() => {
              void refetch();
            }}
          >
            Làm mới
          </Button>
          {/* Tạm thời ẩn nút thêm khách hàng theo yêu cầu người dùng cho đến khi form modal được hoàn thiện */}
        </div>
      </Card>

      <Card className="skylux-card">
        {viewState === 'error' ? (
          <div role="alert" className="py-4">
            <Result
              status="error"
              title="Không thể tải danh sách khách hàng"
              subTitle={errorMessage}
              extra={
                <Button
                  type="primary"
                  icon={<ReloadOutlined />}
                  onClick={() => refetch()}
                  loading={isFetching}
                >
                  Thử lại
                </Button>
              }
            />
          </div>
        ) : viewState === 'loading' ? (
          <div role="status" aria-busy="true" aria-label="Đang tải danh sách khách hàng">
            <Skeleton active paragraph={{ rows: 6 }} />
          </div>
        ) : (
          <Table
            dataSource={customers}
            columns={columns}
            rowKey="id"
            loading={isFetching}
            className="skylux-table"
            locale={{
              emptyText: (
                <Empty
                  description={
                    canViewAllCustomers
                      ? 'Chưa có khách hàng nào trong hệ thống'
                      : 'Bạn chưa phụ trách hoặc import khách hàng nào'
                  }
                />
              ),
            }}
            scroll={{ x: 1240 }}
            pagination={{
              current: page,
              pageSize,
              total: data?.meta?.total || 0,
              showSizeChanger: true,
              pageSizeOptions: ['10', '20', '50'],
              showTotal: (total) => `Hiển thị ${customers.length} trong tổng số ${total} khách hàng`,
              onChange: (nextPage, nextPageSize) => {
                setPage(nextPage);
                setPageSize(nextPageSize);
              },
            }}
          />
        )}
      </Card>
            </>
          }
        />
      )}
    </div>
  );
}
