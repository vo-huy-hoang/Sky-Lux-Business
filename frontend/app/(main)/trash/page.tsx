'use client';

import React, { useMemo, useState } from 'react';
import {
  App,
  Button,
  Empty,
  Input,
  Popconfirm,
  Space,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import type { TableColumnsType } from 'antd';
import { RollbackOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useDebounce } from '@/hooks/use-debounce';
import { queryKeys } from '@/lib/query-keys';
import { formatDate } from '@/lib/formatters';
import { trashService } from '@/services/trash.service';
import { TrashEntityType, TrashItem } from '@/types/trash';

const ENTITY_LABELS: Record<TrashEntityType, string> = {
  users: 'Tài khoản người dùng',
  customers: 'Khách hàng',
  contacts: 'Người liên hệ',
  suppliers: 'Nhà cung cấp',
  departments: 'Phòng ban',
  organizations: 'Doanh nghiệp',
  tasks: 'Công việc',
  documents: 'Tài liệu',
  attachments: 'Tệp đính kèm',
  reports: 'Báo cáo đã lưu',
  estimates: 'Dự toán / Báo giá',
};

const ENTITIES = Object.keys(ENTITY_LABELS) as TrashEntityType[];
const ENTITY_QUERY_KEYS: Record<TrashEntityType, readonly unknown[]> = {
  users: queryKeys.users.all,
  customers: queryKeys.customers.all,
  contacts: queryKeys.customers.all,
  suppliers: queryKeys.suppliers.all,
  departments: queryKeys.users.all,
  organizations: queryKeys.organizations.all,
  tasks: queryKeys.tasks.all,
  documents: queryKeys.documents.all,
  attachments: queryKeys.documents.all,
  reports: queryKeys.reports.all,
  estimates: queryKeys.estimates.all,
};

function getPermissionPrefix(entity: TrashEntityType) {
  return entity;
}

export default function TrashPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const isExecutive = Boolean(
    user?.roles?.includes('CEO_ADMIN') || user?.roles?.includes('SUPER_ADMIN'),
  );
  const isSuperAdmin = Boolean(user?.roles?.includes('SUPER_ADMIN'));
  const visibleEntities = useMemo(
    () =>
      ENTITIES.filter(
        (entity) =>
          (entity !== 'organizations' || isSuperAdmin) &&
          (isExecutive || hasPermission(`trash.${getPermissionPrefix(entity)}.view`)),
      ),
    [hasPermission, isExecutive, isSuperAdmin],
  );

  const [entity, setEntity] = useState<TrashEntityType>('users');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const activeEntity = visibleEntities.includes(entity)
    ? entity
    : visibleEntities[0] ?? 'users';

  const trashQuery = useQuery({
    queryKey: queryKeys.trash.list(activeEntity, {
      page,
      pageSize,
      search: debouncedSearch || undefined,
    }),
    queryFn: ({ signal }) =>
      trashService.getDeleted(
        activeEntity,
        { page, pageSize, search: debouncedSearch || undefined },
        { signal },
      ),
    enabled: visibleEntities.includes(activeEntity),
  });

  const restoreMutation = useMutation({
    mutationFn: ({ id }: { id: string }) => trashService.restore(activeEntity, id),
    onSuccess: () => {
      message.success('Đã khôi phục dữ liệu');
      queryClient.invalidateQueries({ queryKey: queryKeys.trash.all });
      queryClient.invalidateQueries({ queryKey: ENTITY_QUERY_KEYS[activeEntity] });
    },
    onError: (error: any) =>
      message.error(
        error?.response?.data?.message ||
          error?.message ||
          'Không thể khôi phục dữ liệu',
      ),
  });

  const columns: TableColumnsType<TrashItem> = [
    {
      title: 'Tên / Nội dung',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, record) => (
        <div className="flex flex-col">
          <Typography.Text strong>{name}</Typography.Text>
          {record.details && (
            <Typography.Text type="secondary" className="text-xs">
              {record.details}
            </Typography.Text>
          )}
        </div>
      ),
    },
    {
      title: 'Liên kết',
      dataIndex: 'relatedName',
      key: 'relatedName',
      render: (relatedName?: string) => relatedName || '—',
    },
    {
      title: 'Ngày xóa',
      dataIndex: 'deletedAt',
      key: 'deletedAt',
      width: 170,
      render: (deletedAt: string) => formatDate(deletedAt),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 150,
      align: 'right',
      render: (_: unknown, record) => {
        const canRestore =
          record.canRestore &&
              (isExecutive || hasPermission(`trash.${getPermissionPrefix(activeEntity)}.restore`));
        const restoreButton = (
          <Button
            icon={<RollbackOutlined />}
            disabled={!canRestore}
            loading={restoreMutation.isPending && restoreMutation.variables?.id === record.id}
            aria-label={`Khôi phục ${record.name}`}
          >
            Khôi phục
          </Button>
        );
        if (!canRestore) {
          return (
            <Tooltip
              title={
                record.restoreBlockedReason ||
                'Bạn không có quyền khôi phục mục này'
              }
            >
              {restoreButton}
            </Tooltip>
          );
        }
        return (
          <Popconfirm
            title="Xác nhận khôi phục"
            description={`Đưa “${record.name}” trở lại danh sách hoạt động?`}
            okText="Khôi phục"
            cancelText="Hủy"
            onConfirm={() => restoreMutation.mutate({ id: record.id })}
          >
            <Tooltip title="Khôi phục về danh sách hoạt động">
              {restoreButton}
            </Tooltip>
          </Popconfirm>
        );
      },
    },
  ];

  if (visibleEntities.length === 0) {
    return (
      <div className="py-12">
        <Empty description="Vai trò của bạn chưa được cấp quyền xem mục nào trong thùng rác" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Typography.Paragraph type="secondary" className="mb-0">
          Dữ liệu xóa mềm có thể được khôi phục. Một số mục liên quan đến hồ sơ đã xóa cần khôi phục hồ sơ trước.
        </Typography.Paragraph>
        <Input.Search
          allowClear
          placeholder={`Tìm trong ${ENTITY_LABELS[activeEntity].toLowerCase()}...`}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          className="max-w-sm"
        />
      </div>

      <Tabs
        activeKey={activeEntity}
        onChange={(key) => {
          setEntity(key as TrashEntityType);
          setPage(1);
        }}
        items={visibleEntities.map((item) => ({
          key: item,
          label: ENTITY_LABELS[item],
        }))}
        tabBarExtraContent={
          <Space size={8}>
            <Tag className="border-0 bg-slate-100 text-slate-600">
              {trashQuery.data?.meta.total ?? 0} mục
            </Tag>
          </Space>
        }
      />

      <Table<TrashItem>
        rowKey="id"
        columns={columns}
        dataSource={trashQuery.data?.data ?? []}
        loading={trashQuery.isLoading}
        locale={{ emptyText: <Empty description="Không có dữ liệu đã xóa" /> }}
        pagination={{
          current: page,
          pageSize,
          total: trashQuery.data?.meta.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50, 100],
          onChange: (nextPage, nextPageSize) => {
            setPage(nextPage);
            setPageSize(nextPageSize);
          },
        }}
        className="skylux-table"
      />
    </div>
  );
}
