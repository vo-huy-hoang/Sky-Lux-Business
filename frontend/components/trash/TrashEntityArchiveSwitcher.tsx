'use client';

import React, { useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Alert, Button, Input, Tag } from 'antd';
import {
  DeleteOutlined,
  ReloadOutlined,
  SearchOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import { useDebounce } from '@/hooks/use-debounce';
import type { TrashEntityType } from '@/types/trash';
import { TRASH_ENTITY_LABELS } from './trash-config';
import { TrashItemsTable } from './TrashItemsTable';
import { useTrashRecords } from './useTrashRecords';

export type TrashArchiveMode = 'active' | 'archived';

export interface TrashEntityArchiveSwitcherProps {
  entity: TrashEntityType;
  activeLabel: string;
  activeCount?: number;
  mode: TrashArchiveMode;
  onModeChange: (mode: TrashArchiveMode) => void;
  activeContent: React.ReactNode;
  onRestored?: () => void;
}

export function TrashEntityArchiveSwitcher({
  entity,
  activeLabel,
  activeCount,
  mode,
  onModeChange,
  activeContent,
  onRestored,
}: TrashEntityArchiveSwitcherProps) {
  const router = useRouter();
  const baseId = useId();
  const activeTabRef = useRef<HTMLButtonElement>(null);
  const archivedTabRef = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const { canView, canRestore, query, restoreMutation, restoreAllMutation } =
    useTrashRecords({
      entity,
      page,
      pageSize,
      search: debouncedSearch,
      enabled: mode === 'archived',
      onRestored,
    });

  if (!canView) {
    return <>{activeContent}</>;
  }

  const activeTabId = `${baseId}-tab-active`;
  const archivedTabId = `${baseId}-tab-archived`;
  const panelId = `${baseId}-panel`;

  const switchMode = (nextMode: TrashArchiveMode, moveFocus = false) => {
    if (nextMode === 'archived') {
      setPage(1);
    }
    onModeChange(nextMode);
    if (moveFocus) {
      requestAnimationFrame(() => {
        if (nextMode === 'active') {
          activeTabRef.current?.focus();
        } else {
          archivedTabRef.current?.focus();
        }
      });
    }
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      switchMode(mode === 'active' ? 'archived' : 'active', true);
    } else if (event.key === 'Home') {
      event.preventDefault();
      switchMode('active', true);
    } else if (event.key === 'End') {
      event.preventDefault();
      switchMode('archived', true);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={`Chế độ hiển thị ${TRASH_ENTITY_LABELS[entity]}`}
          className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-1 shadow-2xs"
        >
          <button
            ref={activeTabRef}
            id={activeTabId}
            type="button"
            role="tab"
            tabIndex={mode === 'active' ? 0 : -1}
            aria-selected={mode === 'active'}
            aria-controls={panelId}
            onClick={() => switchMode('active')}
            onKeyDown={handleTabKeyDown}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
              mode === 'active'
                ? 'bg-[var(--color-primary-soft)] text-[var(--color-primary-800)] shadow-2xs'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
            }`}
          >
            <UnorderedListOutlined aria-hidden="true" />
            <span>{activeLabel}</span>
            {typeof activeCount === 'number' && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold font-mono tabular-nums ${
                  mode === 'active'
                    ? 'bg-[var(--color-surface)] text-[var(--color-primary-800)]'
                    : 'bg-[var(--color-rank-bg)] text-[var(--color-text-muted)]'
                }`}
              >
                {activeCount}
              </span>
            )}
          </button>

          <button
            ref={archivedTabRef}
            id={archivedTabId}
            type="button"
            role="tab"
            tabIndex={mode === 'archived' ? 0 : -1}
            aria-selected={mode === 'archived'}
            aria-controls={panelId}
            onClick={() => switchMode('archived')}
            onKeyDown={handleTabKeyDown}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
              mode === 'archived'
                ? 'bg-[var(--color-danger-soft)] text-[var(--color-danger-strong)] shadow-2xs'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]'
            }`}
          >
            <DeleteOutlined aria-hidden="true" />
            <span>Thùng rác</span>
            {typeof query.data?.meta.total === 'number' && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold font-mono tabular-nums ${
                  mode === 'archived'
                    ? 'bg-[var(--color-surface)] text-[var(--color-danger-strong)]'
                    : 'bg-[var(--color-rank-bg)] text-[var(--color-text-muted)]'
                }`}
              >
                {query.data.meta.total}
              </span>
            )}
          </button>
        </div>

        {mode === 'archived' && (
          <Input
            placeholder={`Tìm ${TRASH_ENTITY_LABELS[entity].toLowerCase()} đã xóa...`}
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
            className="max-w-xs"
          />
        )}
      </div>

      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={mode === 'active' ? activeTabId : archivedTabId}
      >
        {mode === 'active' ? (
          <>{activeContent}</>
        ) : (
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--color-divider)] bg-[var(--color-surface-muted)]">
              <span className="text-xs font-medium text-[var(--color-text-muted)]">
                Danh sách {TRASH_ENTITY_LABELS[entity].toLowerCase()} đã xóa mềm
              </span>
              <Tag className="m-0 border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-muted)] font-mono tabular-nums">
                {query.data?.meta.total ?? 0} mục
              </Tag>
            </div>

            {query.isError && (
              <div className="p-4 border-b border-[var(--color-divider)]">
                <Alert
                  type="error"
                  showIcon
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
              </div>
            )}

            <TrashItemsTable
              entity={entity}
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
                restoreMutation.isPending
                  ? restoreMutation.variables
                  : undefined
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
            />
          </div>
        )}
      </div>
    </div>
  );
}
