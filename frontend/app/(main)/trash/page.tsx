'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Button, Card, Input, Result, Tabs, Tag } from 'antd';
import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { useAuthStore } from '@/lib/stores/auth-store';
import {
  canAccessTrash,
  canViewTrashEntity,
} from '@/lib/authorization-policy';
import { useDebounce } from '@/hooks/use-debounce';
import type { TrashEntityType } from '@/types/trash';
import {
  TRASH_ENTITIES,
  TRASH_ENTITY_LABELS,
} from '@/components/trash/trash-config';
import { TrashItemsTable } from '@/components/trash/TrashItemsTable';
import { useTrashRecords } from '@/components/trash/useTrashRecords';

export default function TrashPage() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const hasTrashAccess = canAccessTrash(user);

  const visibleEntities = useMemo(
    () =>
      hasTrashAccess
        ? TRASH_ENTITIES.filter((entity) => canViewTrashEntity(user, entity))
        : [],
    [hasTrashAccess, user],
  );

  const [selectedTab, setSelectedTab] = useState<TrashEntityType>('customers');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const activeTab = useMemo(() => {
    if (visibleEntities.includes(selectedTab)) return selectedTab;
    return visibleEntities[0] || 'customers';
  }, [selectedTab, visibleEntities]);

  const { canRestore, query, restoreMutation, restoreAllMutation } =
    useTrashRecords({
      entity: activeTab,
      page,
      pageSize,
      search: debouncedSearch,
      enabled: hasTrashAccess && visibleEntities.length > 0,
    });

  if (!hasTrashAccess || visibleEntities.length === 0) {
    return (
      <div className="p-6">
        <Result
          status="403"
          title="Không có quyền truy cập"
          subTitle="Tài khoản của bạn chưa được cấp quyền xem thùng rác dữ liệu."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="skylux-card">
        <Tabs
          activeKey={activeTab}
          onChange={(key) => {
            setSelectedTab(key as TrashEntityType);
            setPage(1);
          }}
          items={visibleEntities.map((entity) => ({
            key: entity,
            label: TRASH_ENTITY_LABELS[entity],
          }))}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <Input
            placeholder={`Tìm ${TRASH_ENTITY_LABELS[activeTab].toLowerCase()} đã xóa...`}
            prefix={
              <SearchOutlined
                aria-hidden="true"
                className="text-[var(--color-text-soft)]"
              />
            }
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            allowClear
            className="max-w-sm"
          />
          <Tag className="border border-[var(--color-border)] bg-[var(--color-surface-muted)] text-[var(--color-text-muted)] font-mono tabular-nums">
            {query.data?.meta.total ?? 0} mục
          </Tag>
        </div>

        {query.isError && (
          <Alert
            type="error"
            showIcon
            className="mb-4"
            title="Không thể tải dữ liệu thùng rác"
            description={
              query.error instanceof Error
                ? query.error.message
                : 'Đã xảy ra lỗi khi tải danh sách bản ghi đã xóa.'
            }
            action={
              <Button
                size="small"
                icon={<ReloadOutlined aria-hidden="true" />}
                onClick={() => query.refetch()}
              >
                Thử lại
              </Button>
            }
          />
        )}

        <TrashItemsTable
          entity={activeTab}
          items={query.data?.data ?? []}
          loading={query.isLoading}
          total={query.data?.meta.total ?? 0}
          page={page}
          pageSize={pageSize}
          canRestore={canRestore}
          restoringAll={restoreAllMutation.isPending}
          restoreBusy={
            restoreMutation.isPending || restoreAllMutation.isPending
          }
          restoringId={
            restoreMutation.isPending ? restoreMutation.variables : undefined
          }
          onPageChange={(nextPage, nextPageSize) => {
            setPage(nextPage);
            setPageSize(nextPageSize);
          }}
          onRestore={(id) => restoreMutation.mutate(id)}
          onRestoreAll={() =>
            restoreAllMutation.mutate(debouncedSearch.trim() || undefined)
          }
          onOpenRoute={(href) => router.push(href)}
          onSelectEntityTab={(entityTab) => {
            setSelectedTab(entityTab);
            setPage(1);
          }}
        />
      </Card>
    </div>
  );
}
