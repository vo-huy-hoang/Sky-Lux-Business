'use client';

import React, { useState } from 'react';
import {
  App,
  Button,
  Card,
  Empty,
  Input,
  Popconfirm,
  Result,
  Segmented,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import type { TableColumnsType } from 'antd';
import {
  DeleteOutlined,
  FolderOpenOutlined,
  RollbackOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useDebounce } from '@/hooks/use-debounce';
import { formatDate } from '@/lib/formatters';
import { queryKeys } from '@/lib/query-keys';
import { trashService } from '@/services/trash.service';
import type { TrashEntityType, TrashItem } from '@/types/trash';

type DirectoryEntity = Extract<TrashEntityType, 'customers' | 'suppliers'>;
type DirectoryMode = 'active' | 'archived';

interface TrashEntityArchiveSwitcherProps {
  entity: DirectoryEntity;
  activeLabel: string;
  activeCount?: number;
  mode: DirectoryMode;
  onModeChange: (mode: DirectoryMode) => void;
  activeContent: React.ReactNode;
}

const ENTITY_LABELS: Record<DirectoryEntity, string> = {
  customers: 'khách hàng',
  suppliers: 'nhà cung cấp',
};

const ENTITY_QUERY_KEYS: Record<DirectoryEntity, readonly unknown[]> = {
  customers: queryKeys.customers.all,
  suppliers: queryKeys.suppliers.all,
};

export function TrashEntityArchiveSwitcher({
  entity,
  activeLabel,
  activeCount,
  mode,
  onModeChange,
  activeContent,
}: TrashEntityArchiveSwitcherProps) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const isExecutive = Boolean(
    user?.roles?.includes('CEO_ADMIN') || user?.roles?.includes('SUPER_ADMIN'),
  );
  const canViewArchive =
    isExecutive ||
    (hasPermission('trash.access') && hasPermission(`trash.${entity}.view`));
  const canRestore =
    isExecutive ||
    (hasPermission('trash.access') && hasPermission(`trash.${entity}.restore`));

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const countQuery = useQuery({
    queryKey: queryKeys.trash.list(entity, { page: 1, pageSize: 1 }),
    queryFn: ({ signal }) =>
      trashService.getDeleted(entity, { page: 1, pageSize: 1 }, { signal }),
    enabled: canViewArchive,
  });

  const archiveQuery = useQuery({
    queryKey: queryKeys.trash.list(entity, {
      page,
      pageSize,
      search: debouncedSearch || undefined,
    }),
    queryFn: ({ signal }) =>
      trashService.getDeleted(
        entity,
        { page, pageSize, search: debouncedSearch || undefined },
        { signal },
      ),
    enabled: canViewArchive && mode === 'archived',
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => trashService.restore(entity, id),
    onSuccess: () => {
      message.success(`Đã khôi phục ${ENTITY_LABELS[entity]}`);
      queryClient.invalidateQueries({ queryKey: queryKeys.trash.all });
      queryClient.invalidateQueries({ queryKey: ENTITY_QUERY_KEYS[entity] });
    },
    onError: (error: any) =>
      message.error(
        error?.response?.data?.message ||
          error?.message ||
          `Không thể khôi phục ${ENTITY_LABELS[entity]}`,
      ),
  });

  const columns: TableColumnsType<TrashItem> = [
    {
      title: entity === 'customers' ? 'Khách hàng' : 'Nhà cung cấp',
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
      width: 200,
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
        const button = (
          <Button
            icon={<RollbackOutlined />}
            disabled={!canRestore}
            loading={
              restoreMutation.isPending &&
              restoreMutation.variables === record.id
            }
            aria-label={`Khôi phục ${record.name}`}
          >
            Khôi phục
          </Button>
        );

        if (!canRestore) {
          return (
            <Tooltip title="Vai trò của bạn chưa được cấp quyền khôi phục">
              <span>{button}</span>
            </Tooltip>
          );
        }

        return (
          <Popconfirm
            title="Xác nhận khôi phục"
            description={`Đưa “${record.name}” trở lại danh sách hoạt động?`}
            okText="Khôi phục"
            cancelText="Hủy"
            onConfirm={() => restoreMutation.mutate(record.id)}
          >
            {button}
          </Popconfirm>
        );
      },
    },
  ];

  const switcher = (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
      <Segmented
        aria-label={`Danh sách ${ENTITY_LABELS[entity]}`}
        value={canViewArchive ? mode : 'active'}
        onChange={(value) => {
          const nextMode = value as DirectoryMode;
          onModeChange(nextMode);
          setPage(1);
        }}
        options={[
          {
            value: 'active',
            label: (
              <Space size={6} className="px-2 py-1">
                <FolderOpenOutlined className="text-emerald-700" />
                <span className="font-semibold">{activeLabel}</span>
                {typeof activeCount === 'number' && (
                  <Tag className="m-0 border-0 bg-emerald-50 px-2 font-bold text-emerald-800">
                    {activeCount}
                  </Tag>
                )}
              </Space>
            ),
          },
          ...(canViewArchive
            ? [
                {
                  value: 'archived',
                  label: (
                    <Space size={6} className="px-2 py-1">
                      <DeleteOutlined className="text-rose-600" />
                      <span className="font-semibold">Thùng rác / Đã lưu trữ</span>
                      {countQuery.isSuccess && (
                        <Tag
                          className={`m-0 border-0 px-2 font-bold ${
                            countQuery.data.meta.total > 0
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {countQuery.data.meta.total}
                        </Tag>
                      )}
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />
      {mode === 'archived' && (
        <Input.Search
          allowClear
          placeholder={`Tìm ${ENTITY_LABELS[entity]} đã xóa...`}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          className="max-w-sm"
        />
      )}
    </div>
  );

  if (!canViewArchive || mode === 'active') {
    return (
      <>
        {switcher}
        {activeContent}
      </>
    );
  }

  return (
    <>
      {switcher}
      {archiveQuery.isError ? (
        <Result
          status="error"
          title={`Không thể tải ${ENTITY_LABELS[entity]} đã lưu trữ`}
          extra={
            <Button onClick={() => archiveQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : (
        <Card className="skylux-card">
          <Table<TrashItem>
            rowKey="id"
            columns={columns}
            dataSource={archiveQuery.data?.data ?? []}
            loading={archiveQuery.isLoading}
            locale={{
              emptyText: <Empty description="Thùng rác đang trống." />,
            }}
            pagination={{
              current: page,
              pageSize,
              total: archiveQuery.data?.meta.total ?? 0,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50],
              onChange: (nextPage, nextPageSize) => {
                setPage(nextPage);
                setPageSize(nextPageSize);
              },
            }}
            className="skylux-table"
          />
        </Card>
      )}
    </>
  );
}

