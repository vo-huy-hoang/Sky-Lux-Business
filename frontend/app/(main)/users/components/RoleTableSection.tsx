'use client';

import React from 'react';
import {
  App,
  Table,
  Button,
  Tag,
  Space,
  Input,
  Badge,
  Tooltip,
  Popconfirm,
} from 'antd';
import {
  SafetyCertificateOutlined,
  PlusOutlined,
  EditOutlined,
  SearchOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { rbacService, type RoleItem } from '@/services/rbac.service';
import { useRbacStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { themeTokens } from '@/lib/theme/tokens.config';
import { queryKeys } from '@/lib/query-keys';
import { canEditRolePermissions } from '@/lib/authorization-policy';
import { useAuthStore } from '@/lib/stores/auth-store';

export interface RoleTableSectionProps {
  roles: RoleItem[];
  isLoading: boolean;
}

export default function RoleTableSection({
  roles,
  isLoading,
}: RoleTableSectionProps) {
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const {
    roleSearch,
    setRoleSearch,
    openCreateRole,
    openEditRole,
    openPermMatrix,
  } = useRbacStore(
    useShallow((s) => ({
      roleSearch: s.roleSearch,
      setRoleSearch: s.setRoleSearch,
      openCreateRole: s.openCreateRole,
      openEditRole: s.openEditRole,
      openPermMatrix: s.openPermMatrix,
    })),
  );

  const deleteRoleMutation = useMutation({
    mutationFn: ({ id, force = false }: { id: string; force?: boolean }) =>
      rbacService.deleteRole(id, force),
    onSuccess: () => {
      message.success('Đã xóa vĩnh viễn vai trò');
      queryClient.invalidateQueries({ queryKey: queryKeys.users.roles() });
      queryClient.invalidateQueries({ queryKey: queryKeys.users.all });
    },
    onError: (error: any, variables) => {
      if (error?.code === 'ROLE_WOULD_LEAVE_USERS_ROLELESS') {
        const blockedCount = error?.response?.data?.details?.count;
        modal.warning({
          title: 'Cần gán vai trò khác trước khi xóa',
          content: `${blockedCount ?? 'Một số'} nhân viên chỉ đang có vai trò này. Hãy gán cho họ ít nhất một vai trò khác rồi thử xóa lại.`,
          okText: 'Đã hiểu',
        });
        return;
      }

      if (error?.code === 'ROLE_HAS_ASSIGNED_USERS' && !variables.force) {
        const assignedCount = error?.response?.data?.details?.count;
        modal.confirm({
          title: 'Vai trò đang được gán cho nhân viên',
          content: `Xóa vĩnh viễn sẽ gỡ vai trò này khỏi ${assignedCount ?? 'các'} nhân viên và thu hồi phiên đăng nhập hiện tại của họ. Tài khoản không bị xóa; quyền từ các vai trò khác vẫn được giữ. Bạn có muốn tiếp tục không?`,
          okText: 'Xóa vĩnh viễn và gỡ vai trò',
          cancelText: 'Hủy',
          okButtonProps: { danger: true },
          onOk: async () => {
            try {
              await deleteRoleMutation.mutateAsync({
                id: variables.id,
                force: true,
              });
            } catch {
              // The mutation displays its own error feedback.
            }
          },
        });
        return;
      }

      message.error(error?.message || 'Không thể xóa vai trò');
    },
  });

  const roleColumns = [
    {
      title: 'Mã vai trò',
      dataIndex: 'code',
      key: 'code',
      render: (code: string, record: RoleItem) => (
        <Space>
          <span className="font-mono font-bold text-[var(--color-primary-700)]">
            {code}
          </span>
          {record.isSystem && (
            <Tag className="text-[10px] uppercase font-bold border border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] text-[var(--color-warning-strong)]">
              Hệ thống
            </Tag>
          )}
        </Space>
      ),
    },
    {
      title: 'Tên vai trò',
      dataIndex: 'name',
      key: 'name',
      render: (name: string) => (
        <span className="font-semibold text-[var(--color-text)]">{name}</span>
      ),
    },
    {
      title: 'Mô tả',
      dataIndex: 'description',
      key: 'description',
      render: (desc: string) => (
        <span className="text-[var(--color-text-muted)] text-xs">
          {desc || '-'}
        </span>
      ),
    },
    {
      title: 'Số quyền hạn',
      key: 'permCount',
      render: (_: any, record: RoleItem) => (
        <Badge
          count={record.permissionCount || 0}
          overflowCount={999}
          style={{
            backgroundColor:
              record.permissionCount > 0 ? themeTokens.semantic.success.main : themeTokens.neutral.textSoft,
          }}
        />
      ),
    },
    {
      title: 'Hành động',
      key: 'actions',
      render: (_: any, record: RoleItem) => (
        <Space size={8}>
          <Tooltip title="Chỉnh sửa thông tin">
            <Button
              size="small"
              aria-label={`Chỉnh sửa vai trò ${record.name}`}
              icon={<EditOutlined aria-hidden="true" />}
              onClick={() => openEditRole(record)}
            />
          </Tooltip>
          <Button
            size="small"
            type="primary"
            icon={<SafetyCertificateOutlined aria-hidden="true" />}
            onClick={() =>
              openPermMatrix(
                record,
                record.permissions?.map((p) => p.code) || [],
              )
            }
            className="bg-[var(--color-primary-900)] hover:bg-[var(--color-primary-950)] border-none text-xs"
          >
            {canEditRolePermissions(currentUser, record) ? 'Phân quyền' : 'Xem quyền'}
          </Button>
          {!record.isSystem && (
            <Popconfirm
              title="Xóa vai trò này?"
              description="Vai trò sẽ bị xóa vĩnh viễn. Nếu đang được gán, bạn sẽ được hỏi xác nhận trước khi gỡ vai trò khỏi nhân viên. Nhân viên cần còn ít nhất một vai trò khác."
              onConfirm={() => deleteRoleMutation.mutate({ id: record.id })}
              okText="Xóa vĩnh viễn"
              cancelText="Hủy"
              okButtonProps={{ danger: true }}
            >
              <Tooltip title="Xóa vai trò">
                <Button
                  size="small"
                  danger
                  aria-label={`Xóa vai trò ${record.name}`}
                  icon={<DeleteOutlined aria-hidden="true" />}
                  loading={
                    deleteRoleMutation.isPending &&
                    deleteRoleMutation.variables?.id === record.id
                  }
                />
              </Tooltip>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div className="space-y-4 pt-2">
      <div className="flex justify-between items-center gap-4">
        <Input
          placeholder="Tìm theo mã hoặc tên vai trò..."
          prefix={
            <SearchOutlined
              aria-hidden="true"
              className="text-[var(--color-text-soft)]"
            />
          }
          value={roleSearch}
          onChange={(e) => setRoleSearch(e.target.value)}
          className="max-w-md"
          allowClear
        />
        <Button
          type="primary"
          icon={<PlusOutlined aria-hidden="true" />}
          onClick={openCreateRole}
          className="bg-[var(--color-primary-900)] hover:bg-[var(--color-primary-950)] border-none"
        >
          Thêm vai trò
        </Button>
      </div>

      <Table
        dataSource={roles}
        columns={roleColumns}
        rowKey="id"
        loading={isLoading}
        pagination={{ pageSize: 20 }}
        className="border border-[var(--color-border)] rounded-lg overflow-hidden"
        scroll={{ x: 700 }}
      />
    </div>
  );
}
