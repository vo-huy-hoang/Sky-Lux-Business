'use client';

import React from 'react';
import Link from 'next/link';
import { Button, Popconfirm, Space, Tooltip } from 'antd';
import {
  DeleteOutlined,
  EyeOutlined,
  RollbackOutlined,
} from '@ant-design/icons';
import {
  getDossierDeleteEligibility,
  getDossierPurgeEligibility,
  getDossierRestoreEligibility,
  UserContextForDelete,
} from '@/lib/dossier-delete-policy';
import { DossierItem } from '@/types/dossier';
import { getDisplayCode } from '@/lib/display-code';

export interface DossierActiveRowActionsProps {
  record: DossierItem;
  currentUser: UserContextForDelete | null | undefined;
  hasPermission?: (permission: string) => boolean;
  hasRole?: (role: string | string[]) => boolean;
  isDeleting: boolean;
  onDelete: (record: DossierItem) => Promise<boolean>;
  onOpenDangerModal: (record: DossierItem) => void;
}

export const DossierActiveRowActions: React.FC<
  DossierActiveRowActionsProps
> = ({
  record,
  currentUser,
  hasPermission,
  hasRole,
  isDeleting,
  onDelete,
  onOpenDangerModal,
}) => {
  const {
    canDelete: canDeleteThisDossier,
    disableReason,
    requiresDangerConfirmation,
    confirmTooltip,
  } = getDossierDeleteEligibility(record, currentUser, {
    hasPermission,
    hasRole,
  });

  return (
    <Space size={8}>
      <Tooltip title="Xem chi tiết">
        <Link href={`/dossiers/${record.id}`} aria-label="Xem chi tiết">
          <Button
            icon={<EyeOutlined />}
            className="border-slate-200 text-slate-600 hover:!border-emerald-500 hover:!bg-emerald-50/60 hover:!text-emerald-700"
            aria-label="Xem chi tiết"
          />
        </Link>
      </Tooltip>
      {canDeleteThisDossier ? (
        requiresDangerConfirmation ? (
          <Tooltip title={confirmTooltip}>
            <Button
              icon={<DeleteOutlined />}
              loading={isDeleting}
              onClick={() => onOpenDangerModal(record)}
              className="border-slate-200 text-slate-500 hover:!border-rose-300 hover:!bg-rose-50 hover:!text-rose-600"
              aria-label={`Xóa hồ sơ ${getDisplayCode(record)}`}
            />
          </Tooltip>
        ) : (
          <Popconfirm
            title="Xác nhận xóa hồ sơ"
            description="Bạn có chắc chắn muốn xóa hồ sơ này? Dự toán kèm theo sẽ bị xóa tạm thời."
            onConfirm={() => onDelete(record)}
            okText="Xóa hồ sơ"
            cancelText="Hủy"
            okButtonProps={{ danger: true, loading: isDeleting }}
          >
            <Tooltip title="Xóa hồ sơ">
              <Button
                icon={<DeleteOutlined />}
                loading={isDeleting}
                className="border-slate-200 text-slate-500 hover:!border-rose-300 hover:!bg-rose-50 hover:!text-rose-600"
                aria-label={`Xóa hồ sơ ${getDisplayCode(record)}`}
              />
            </Tooltip>
          </Popconfirm>
        )
      ) : (
        <Tooltip title={disableReason || 'Không thể xóa hồ sơ này'}>
          <Button
            icon={<DeleteOutlined />}
            disabled
            className="border-slate-200 text-slate-300 opacity-50"
            aria-label={`Xóa hồ sơ ${getDisplayCode(record)} (vô hiệu)`}
          />
        </Tooltip>
      )}
    </Space>
  );
};

export interface DossierArchivedRowActionsProps {
  record: DossierItem;
  currentUser: UserContextForDelete | null | undefined;
  hasPermission?: (permission: string) => boolean;
  hasRole?: (role: string | string[]) => boolean;
  isRestoring: boolean;
  isPurging: boolean;
  onRestore: (record: DossierItem) => Promise<boolean>;
  onOpenPurgeModal: (record: DossierItem) => void;
}

export const DossierArchivedRowActions: React.FC<
  DossierArchivedRowActionsProps
> = ({
  record,
  currentUser,
  hasPermission,
  hasRole,
  isRestoring,
  isPurging,
  onRestore,
  onOpenPurgeModal,
}) => {
  const { canRestore, disableReason: restoreDisableReason } =
    getDossierRestoreEligibility(record, currentUser, {
      hasRole,
      hasPermission,
    });
  const { canPurge } = getDossierPurgeEligibility(record, currentUser, {
    hasRole,
    hasPermission,
  });

  return (
    <Space size={8}>
      {!canRestore ? (
        <Tooltip
          title={restoreDisableReason || 'Không có quyền khôi phục hồ sơ'}
        >
          <Button
            disabled
            icon={<RollbackOutlined />}
            className="font-medium"
          >
            Khôi phục
          </Button>
        </Tooltip>
      ) : (
        <Popconfirm
          title="Xác nhận khôi phục hồ sơ"
          description={
            <div className="max-w-[280px]">
              Bạn có chắc chắn muốn khôi phục hồ sơ{' '}
              <strong className="text-emerald-700">[{getDisplayCode(record)}]</strong> về
              danh sách hoạt động?
            </div>
          }
          onConfirm={() => onRestore(record)}
          okText="Khôi phục"
          cancelText="Hủy"
          okButtonProps={{ loading: isRestoring }}
        >
          <Tooltip title="Khôi phục hồ sơ về bảng hoạt động">
            <Button
              icon={<RollbackOutlined />}
              loading={isRestoring}
              className="border-emerald-600 text-emerald-700 hover:border-emerald-700 hover:text-emerald-800 font-medium"
            >
              Khôi phục
            </Button>
          </Tooltip>
        </Popconfirm>
      )}

      {canPurge && (
        <Tooltip title="Xóa vĩnh viễn khỏi hệ thống (Cần xác nhận mã)">
          <Button
            danger
            icon={<DeleteOutlined />}
            loading={isPurging}
            onClick={() => onOpenPurgeModal(record)}
            className="text-rose-600 hover:text-rose-700"
            aria-label="purge-dossier-button"
          />
        </Tooltip>
      )}
    </Space>
  );
};
