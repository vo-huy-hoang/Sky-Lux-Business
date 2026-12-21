'use client';

import React from 'react';
import { App, Modal, Checkbox } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { rbacService } from '@/services/rbac.service';
import { useRbacStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { queryKeys } from '@/lib/query-keys';
import { useUserRoles } from '@/hooks/use-users';
import { useAuthStore } from '@/lib/stores/auth-store';
import { canSelectAssignableRole } from '@/lib/authorization-policy';

export default function UserRoleModal() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();

  const {
    isUserRoleModalOpen,
    selectedUserForRoles,
    selectedUserRoleIds,
    setSelectedUserRoleIds,
    closeUserRoleModal,
  } = useRbacStore(
    useShallow((s) => ({
      isUserRoleModalOpen: s.isUserRoleModalOpen,
      selectedUserForRoles: s.selectedUserForRoles,
      selectedUserRoleIds: s.selectedUserRoleIds,
      setSelectedUserRoleIds: s.setSelectedUserRoleIds,
      closeUserRoleModal: s.closeUserRoleModal,
    })),
  );

  // 1. Fetch All Roles (Deep Hook with signal)
  const currentActor = useAuthStore((state) => state.user);
  const isSuperAdmin = useAuthStore((state) => state.isPlatformSuperAdmin());
  const { data: rolesData } = useUserRoles('', {
    enabled: !isSuperAdmin && isUserRoleModalOpen,
  });
  const roles = rolesData || [];
  const assignableRoles = roles.filter((role) =>
    canSelectAssignableRole(currentActor ?? { isSuperAdmin }, role.code),
  );

  const assignUserRolesMutation = useMutation({
    mutationFn: async ({ userId, roleIds }: { userId: string; roleIds: string[] }) => {
      return rbacService.assignUserRoles(userId, roleIds);
    },
    onSuccess: () => {
      message.success('Cập nhật vai trò cho người dùng thành công');
      closeUserRoleModal();
      queryClient.invalidateQueries({ queryKey: queryKeys.users.all });
    },
    onError: (err: any) => {
      message.error(err.message || 'Lỗi khi gán vai trò');
    },
  });

  return (
    <Modal
      title={`Gán vai trò cho: ${selectedUserForRoles?.fullName}`}
      rootClassName="users-rbac-modal"
      open={isUserRoleModalOpen}
      onCancel={closeUserRoleModal}
      onOk={() => {
        if (selectedUserForRoles) {
          assignUserRolesMutation.mutate({
            userId: selectedUserForRoles.id,
            roleIds: selectedUserRoleIds,
          });
        }
      }}
      confirmLoading={assignUserRolesMutation.isPending}
      okText="Lưu vai trò"
      cancelText="Hủy"
      destroyOnHidden
    >
      <div className="py-4 space-y-4">
        <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
          <div className="font-medium text-sm text-slate-800">
            {selectedUserForRoles?.fullName} ({selectedUserForRoles?.employeeCode})
          </div>
          <div className="text-xs text-slate-600 font-mono">
            {selectedUserForRoles?.email}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-2">
            Chọn các vai trò áp dụng:
          </label>
          <Checkbox.Group
            value={selectedUserRoleIds}
            onChange={(checkedValues) =>
              setSelectedUserRoleIds(checkedValues as string[])
            }
            className="w-full space-y-2"
          >
            {assignableRoles.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
              >
                <Checkbox value={r.id}>
                  <span className="font-medium text-sm text-slate-800">
                    {r.name}
                  </span>
                  <span className="text-xs text-slate-600 font-mono ml-2">
                    ({r.code})
                  </span>
                </Checkbox>
                <span className="text-xs text-emerald-800 font-medium">
                  {r.permissionCount} quyền
                </span>
              </div>
            ))}
          </Checkbox.Group>
        </div>
      </div>
    </Modal>
  );
}
