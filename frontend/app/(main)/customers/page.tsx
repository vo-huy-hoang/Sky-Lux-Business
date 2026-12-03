'use client';

import React, { useMemo, useState } from 'react';
import {
  Avatar,
  Button,
  Card,
  Col,
  Empty,
  Input,
  Popconfirm,
  Result,
  Row,
  Select,
  Segmented,
  Skeleton,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ArrowUpOutlined,
  CalendarOutlined,
  DeleteOutlined,
  EyeOutlined,
  FolderOpenOutlined,
  ReloadOutlined,
  SearchOutlined,
  StarFilled,
  TeamOutlined,
  UserOutlined,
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
import { formatDateOnly } from '@/lib/formatters';
import { queryKeys } from '@/lib/query-keys';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useRouter } from 'next/navigation';
import { useDebounce } from '@/hooks/use-debounce';
import { SupplierManagementContent } from '../suppliers/components/SupplierManagementContent';
import {
  extractSafeCustomerErrorMessage,
  resolveCustomerDirectorySummary,
  resolveCustomerDirectoryViewState,
} from './directory-state';

const { Text } = Typography;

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
  const router = useRouter();
  const isCeoAdmin = useAuthStore((state) => state.isExecutiveAdmin());
  const isOperator = useAuthStore((state) => state.isOperator());
  const isSales = useAuthStore((state) => state.isSales());
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const canViewAllCustomers =
    isCeoAdmin ||
    isOperator ||
    hasPermission('customer.view.all') ||
    hasPermission('customer.manage.all');
  const canDeleteCustomer = !isSales && (isCeoAdmin || isOperator);
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 350);
  const [customerTypeGroup, setCustomerTypeGroup] = useState<CustomerTypeGroup | undefined>();
  const [status, setStatus] = useState<string | undefined>();
  const [activeDirectoryTab, setActiveDirectoryTab] = useState<'customers' | 'suppliers'>('customers');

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
  });

  const serverSummary = data?.meta?.summary;

  const {
    data: summaryData,
    isLoading: isLoadingSummaryFallback,
    isError: isSummaryError,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: queryKeys.customers.summary(),
    queryFn: ({ signal }) =>
      customersService.getCustomers({ page: 1, limit: 100 }, { signal }),
    enabled: Boolean(data) && !serverSummary && !isError,
  });

  const isLoadingSummary =
    !isError &&
    (isLoading ||
      (Boolean(data) && !serverSummary && isLoadingSummaryFallback));

  const deleteMutation = useMutation({
    mutationFn: (id: string) => customersService.deleteCustomer(id),
    onSuccess: () => {
      message.success('Đã xóa khách hàng');
      queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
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

  const summary = useMemo(
    () =>
      resolveCustomerDirectorySummary({
        isError,
        isSummaryError,
        serverSummary,
        summaryData,
        data,
      }),
    [isError, isSummaryError, serverSummary, summaryData, data],
  );

  const columns = [
    {
      title: 'Mã KH',
      dataIndex: 'code',
      key: 'code',
      width: 120,
      render: (code: string, record: CustomerItem) => (
        <span
          onClick={() => handleViewDetail(record.id)}
          className="font-bold text-slate-900 hover:text-emerald-700 cursor-pointer transition-colors"
        >
          {code}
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

  const hasSummaryError = isError || (!serverSummary && isSummaryError);
  const errorHint = 'Không thể tải dữ liệu';
  const scopeHint = serverSummary
    ? canViewAllCustomers
      ? 'Toàn doanh nghiệp'
      : 'Trong danh sách của bạn'
    : 'Theo trang dữ liệu tải';

  const metricCards = [
    {
      label: 'Tổng khách hàng',
      value: summary.total,
      icon: <TeamOutlined />,
      bubble: 'bg-[var(--color-primary-soft)] text-[var(--color-primary-600)]',
      hint: canViewAllCustomers
        ? 'Khách hàng toàn hệ thống'
        : 'Khách hàng bạn phụ trách / đã import',
    },
    {
      label: 'Đang chăm sóc',
      value: summary.active,
      icon: <UserOutlined />,
      bubble: 'bg-[var(--color-gold-soft)] text-[var(--color-gold)]',
      hint: 'Trạng thái active',
    },
    {
      label: 'Doanh nghiệp',
      value: summary.business,
      icon: <TeamOutlined />,
      bubble: 'bg-[var(--color-info-soft)] text-[var(--color-info)]',
      hint: scopeHint,
    },
    {
      label: 'Cá nhân',
      value: summary.individual,
      icon: <FolderOpenOutlined />,
      bubble: 'bg-[var(--color-primary-soft)] text-[var(--color-primary-600)]',
      hint: scopeHint,
    },
  ];

  return (
    <div className="space-y-5">
      {isCeoAdmin && (
        <Segmented
          block
          value={activeDirectoryTab}
          onChange={(value) => setActiveDirectoryTab(value as 'customers' | 'suppliers')}
          options={[{ label: 'Khách hàng', value: 'customers' }, { label: 'Nhà cung cấp', value: 'suppliers' }]}
          className="max-w-[420px]"
        />
      )}

      {activeDirectoryTab === 'suppliers' && isCeoAdmin ? (
        <SupplierManagementContent />
      ) : (
        <>
      <Row gutter={[16, 16]}>
        {metricCards.map((metric) => (
          <Col xs={24} sm={12} xl={6} key={metric.label}>
            <Card className="skylux-card skylux-kpi">
              <div className="flex items-center gap-5">
                <span className={`skylux-icon-bubble ${metric.bubble}`}>{metric.icon}</span>
                <div>
                  <Text className="text-sm text-slate-500">{metric.label}</Text>
                  <div className="mt-1 text-[30px] font-bold leading-none text-[var(--color-primary-900)]">
                    {isLoadingSummary ? <Skeleton.Input active size="small" /> : metric.value}
                  </div>
                  <div
                    className={`mt-3 text-xs font-medium ${
                      hasSummaryError
                        ? 'text-[var(--color-danger)]'
                        : 'text-[var(--color-primary-600)]'
                    }`}
                  >
                    {!hasSummaryError && <ArrowUpOutlined />}{' '}
                    {hasSummaryError ? errorHint : metric.hint}
                  </div>
                </div>
              </div>
            </Card>
          </Col>
        ))}
      </Row>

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
              if (!serverSummary && isSummaryError) {
                void refetchSummary();
              }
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
      )}
    </div>
  );
}
