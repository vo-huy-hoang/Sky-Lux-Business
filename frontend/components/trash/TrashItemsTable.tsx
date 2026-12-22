'use client';

import React, { useMemo } from 'react';
import { Button, Popconfirm, Table, Tag, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  FolderOpenOutlined,
  StopOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import { formatDateTime } from '@/lib/formatters';
import type { TrashEntityType, TrashItem } from '@/types/trash';
import {
  getTrashParentShortcut,
  TRASH_ENTITY_LABELS,
} from './trash-config';

export interface TrashItemsTableProps {
  entity: TrashEntityType;
  items: TrashItem[];
  loading: boolean;
  total: number;
  page: number;
  pageSize: number;
  canRestore: boolean;
  restoringId?: string;
  restoringAll?: boolean;
  restoreBusy?: boolean;
  emptyDescription?: string;
  onPageChange: (page: number, pageSize: number) => void;
  onRestore: (id: string) => void;
  onRestoreAll?: () => void;
  onOpenRoute?: (href: string) => void;
  onSelectEntityTab?: (entity: TrashEntityType) => void;
}

export function TrashItemsTable({
  entity,
  items,
  loading,
  total,
  page,
  pageSize,
  canRestore,
  restoringId,
  restoringAll = false,
  restoreBusy = false,
  emptyDescription,
  onPageChange,
  onRestore,
  onRestoreAll,
  onOpenRoute,
  onSelectEntityTab,
}: TrashItemsTableProps) {
  const columns: ColumnsType<TrashItem> = useMemo(
    () => [
      {
        title: 'Tên bản ghi',
        dataIndex: 'name',
        key: 'name',
        render: (name: string, record) => (
          <div className="min-w-0">
            <div className="font-medium text-[var(--color-text)] truncate">
              {name}
            </div>
            {record.details && (
              <div className="text-xs text-[var(--color-text-muted)] truncate">
                {record.details}
              </div>
            )}
          </div>
        ),
      },
      {
        title: 'Liên kết',
        dataIndex: 'relatedName',
        key: 'relatedName',
        width: 240,
        render: (related?: string) =>
          related ? (
            <Tag className="border border-[var(--color-border)] bg-[var(--color-surface-muted)] text-[var(--color-text-muted)] font-mono text-xs">
              {related}
            </Tag>
          ) : (
            <span className="text-[var(--color-text-soft)]">—</span>
          ),
      },
      {
        title: 'Thời gian xóa',
        dataIndex: 'deletedAt',
        key: 'deletedAt',
        width: 180,
        render: (val: string) => (
          <span className="font-mono tabular-nums text-xs text-[var(--color-text-muted)]">
            {formatDateTime(val)}
          </span>
        ),
      },
      {
        title: 'Thao tác',
        key: 'actions',
        width: 240,
        render: (_: unknown, record) => {
          const blocked = !record.canRestore;
          const shortcut = blocked
            ? getTrashParentShortcut(record, entity)
            : null;
          const disabledReason = blocked
            ? record.restoreBlockedReason ||
              'Cần khôi phục dữ liệu gốc trước khi khôi phục mục này'
            : 'Bạn chưa được cấp quyền khôi phục nhóm dữ liệu này';

          return (
            <div className="flex flex-col items-start gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {!canRestore || blocked ? (
                  <Tooltip title={disabledReason}>
                    <span
                      tabIndex={0}
                      className="inline-flex cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary-700)] rounded"
                    >
                      <Button
                        size="small"
                        disabled
                        icon={
                          blocked ? (
                            <StopOutlined aria-hidden="true" />
                          ) : (
                            <UndoOutlined aria-hidden="true" />
                          )
                        }
                        aria-label={`Khôi phục ${record.name}`}
                      >
                        Khôi phục
                      </Button>
                    </span>
                  </Tooltip>
                ) : (
                  <Popconfirm
                    title={`Khôi phục ${TRASH_ENTITY_LABELS[entity].toLowerCase()}?`}
                    description={`Khôi phục "${record.name}" về trạng thái hoạt động.`}
                    onConfirm={() => onRestore(record.id)}
                    okText="Khôi phục"
                    cancelText="Hủy"
                  >
                    <Button
                      size="small"
                      type="primary"
                      icon={<UndoOutlined aria-hidden="true" />}
                      loading={restoringId === record.id}
                      disabled={restoringAll}
                      aria-label={`Khôi phục ${record.name}`}
                    >
                      Khôi phục
                    </Button>
                  </Popconfirm>
                )}

                {shortcut &&
                  ((shortcut.kind === 'route' && shortcut.href && onOpenRoute) ||
                    (shortcut.kind === 'tab' &&
                      shortcut.entityTab &&
                      onSelectEntityTab)) && (
                    <Button
                      size="small"
                      type="link"
                      className="px-0 h-auto text-xs"
                      icon={<FolderOpenOutlined aria-hidden="true" />}
                      onClick={() => {
                        if (shortcut.kind === 'route' && shortcut.href) {
                          onOpenRoute?.(shortcut.href);
                        } else if (
                          shortcut.kind === 'tab' &&
                          shortcut.entityTab
                        ) {
                          onSelectEntityTab?.(shortcut.entityTab);
                        }
                      }}
                    >
                      {shortcut.label}
                    </Button>
                  )}
              </div>

              {blocked && record.restoreBlockedReason && (
                <div className="text-[11px] leading-snug text-[var(--color-warning)]">
                  {record.restoreBlockedReason}
                </div>
              )}
            </div>
          );
        },
      },
    ],
    [
      canRestore,
      entity,
      onOpenRoute,
      onRestore,
      onSelectEntityTab,
      restoringAll,
      restoringId,
    ],
  );

  return (
    <>
      {onRestoreAll && canRestore && total > 0 && (
        <div className="flex justify-end px-4 py-3 border-b border-[var(--color-divider)]">
          <Popconfirm
            title={`Khôi phục tất cả ${TRASH_ENTITY_LABELS[entity].toLowerCase()}?`}
            description={`Khôi phục toàn bộ ${total} mục trong danh sách, kể cả ở trang khác. Các mục đang bị chặn sẽ được giữ trong thùng rác.`}
            onConfirm={onRestoreAll}
            okText="Khôi phục tất cả"
            cancelText="Hủy"
          >
            <Button
              size="small"
              icon={<UndoOutlined aria-hidden="true" />}
              loading={restoringAll}
              disabled={loading || restoreBusy}
            >
              Khôi phục tất cả
            </Button>
          </Popconfirm>
        </div>
      )}
      <Table<TrashItem>
        rowKey="id"
        loading={loading}
        columns={columns}
        dataSource={items}
        locale={{
          emptyText:
            emptyDescription ||
            `Không có ${TRASH_ENTITY_LABELS[entity].toLowerCase()} nào trong thùng rác`,
        }}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          onChange: onPageChange,
        }}
        scroll={{ x: 760 }}
      />
    </>
  );
}
