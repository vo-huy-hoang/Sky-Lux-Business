'use client';

import React, { useEffect } from 'react';
import {
  Alert,
  App,
  Modal,
  Checkbox,
  Row,
  Col,
  Space,
  Button,
} from 'antd';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { PermissionItem, rbacService } from '@/services/rbac.service';
import { useRbacStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { useAuthStore } from '@/lib/stores/auth-store';
import {
  CEO_REQUIRED_PERMISSION_CODE,
  canEditRolePermissions,
  isPlatformOnlyPermission,
} from '@/lib/authorization-policy';
import { queryKeys } from '@/lib/query-keys';

const PERMISSION_MODULE_LABELS: Record<string, string> = {
  CUSTOMER: 'Khách hàng',
  SUPPLIER: 'Nhà cung cấp',
  TRASH: 'Thùng rác',
};

const LEGACY_HIDDEN_PERMISSION_CODES = new Set([
  'customer.manage',
  'customer.manage.all',
  'customer.view.all',
  'supplier.manage',
  'supplier.manage.all',
]);

export default function PermissionMatrixModal() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const {
    isPermModalOpen,
    selectedRoleForPerms,
    selectedPermCodes,
    setSelectedPermCodes,
    closePermModal,
  } = useRbacStore(
    useShallow((s) => ({
      isPermModalOpen: s.isPermModalOpen,
      selectedRoleForPerms: s.selectedRoleForPerms,
      selectedPermCodes: s.selectedPermCodes,
      setSelectedPermCodes: s.setSelectedPermCodes,
      closePermModal: s.closePermModal,
    })),
  );


  const user = useAuthStore((s) => s.user);
  const isPlatformSuperAdmin = useAuthStore((s) => s.isPlatformSuperAdmin());

  // 1. Fetch All Permissions
  const { data: permsData } = useQuery({
    queryKey: queryKeys.users.permissions(),
    queryFn: ({ signal }) => rbacService.getPermissions({ limit: 150 }, { signal }),
  });
  const assignablePermissions = (permsData || []).filter(
    (permission) =>
      !LEGACY_HIDDEN_PERMISSION_CODES.has(permission.code) &&
      (isPlatformSuperAdmin || !isPlatformOnlyPermission(permission)),
  );
  const permissionsByModule = assignablePermissions.reduce<
    Record<string, PermissionItem[]>
  >((groups, permission) => {
    const moduleName = permission.module || 'OTHER';
    groups[moduleName] = [...(groups[moduleName] || []), permission];
    return groups;
  }, {});

  // 2. Fetch Detailed Role Permissions
  const selectedRoleId = selectedRoleForPerms?.id;
  const isCeoAdminRole = Boolean(
    selectedRoleForPerms?.isSystem && selectedRoleForPerms.code === 'CEO_ADMIN',
  );
  const canEditSelectedRole = canEditRolePermissions(user, selectedRoleForPerms);
  const isReadOnlySystemRole = Boolean(
    selectedRoleForPerms?.isSystem && !canEditSelectedRole,
  );
  const { data: detailedRole } = useQuery({
    queryKey: queryKeys.users.roleDetail(selectedRoleId || undefined),
    queryFn: ({ signal }) => rbacService.getRole(selectedRoleId!, { signal }),
    enabled: !!selectedRoleId,
  });

  // Sync detailed permission codes to store state when details query loads
  useEffect(() => {
    if (detailedRole) {
      const permissions = detailedRole.permissions || [];
      const codes = (
        isPlatformSuperAdmin
          ? permissions.filter(
              (permission) => !LEGACY_HIDDEN_PERMISSION_CODES.has(permission.code),
            )
          : permissions.filter(
              (permission) =>
                !LEGACY_HIDDEN_PERMISSION_CODES.has(permission.code) &&
                !isPlatformOnlyPermission(permission),
            )
      ).map((permission) => permission.code);
      if (isCeoAdminRole && !codes.includes(CEO_REQUIRED_PERMISSION_CODE)) {
        codes.push(CEO_REQUIRED_PERMISSION_CODE);
      }
      setSelectedPermCodes(codes);
    }
  }, [detailedRole, isCeoAdminRole, isPlatformSuperAdmin, setSelectedPermCodes]);

  const assignPermsMutation = useMutation({
    mutationFn: async ({ roleId, codes }: { roleId: string; codes: string[] }) => {
      const permissionsByCode = new Map(
        assignablePermissions.map((permission) => [permission.code, permission]),
      );
      const effectiveCodes =
        isCeoAdminRole && !codes.includes(CEO_REQUIRED_PERMISSION_CODE)
          ? [...codes, CEO_REQUIRED_PERMISSION_CODE]
          : codes;
      return rbacService.assignRolePermissions(
        roleId,
        effectiveCodes.flatMap((code) => {
          const permission = permissionsByCode.get(code);
          return permission
            ? [{ permissionId: permission.id, scope: 'ALL' as const }]
            : [];
        }),
      );
    },
    onSuccess: () => {
      message.success('Cập nhật quyền cho vai trò thành công');
      closePermModal();
      queryClient.invalidateQueries({ queryKey: queryKeys.users.roles() });
    },
    onError: (err: any) => {
      message.error(err.message || 'Lỗi khi gán quyền');
    },
  });


  return (
    <Modal
      title={
        <div>
          <div className="text-base font-bold text-[var(--color-text)]">
            Phân quyền cho vai trò: {selectedRoleForPerms?.name}
          </div>
          <div className="text-xs text-[var(--color-text-muted)] font-mono font-normal">
            Mã vai trò: {selectedRoleForPerms?.code}
          </div>
        </div>
      }
      open={isPermModalOpen}
      rootClassName="users-rbac-modal"
      onCancel={closePermModal}
      onOk={() => {
        if (isReadOnlySystemRole) {
          closePermModal();
        } else if (selectedRoleForPerms) {
          assignPermsMutation.mutate({
            roleId: selectedRoleForPerms.id,
            codes: selectedPermCodes,
          });
        }
      }}
      confirmLoading={assignPermsMutation.isPending}
      okText={isReadOnlySystemRole ? 'Đóng' : 'Lưu danh sách quyền'}
      cancelText="Đóng"
      cancelButtonProps={{ style: { display: isReadOnlySystemRole ? 'none' : undefined } }}
      width={900}
      destroyOnHidden
    >
      <div className="py-2 max-h-[65dvh] overflow-y-auto pr-2 space-y-6">
        {isReadOnlySystemRole && (
          <Alert
            type="info"
            showIcon
            title="Vai trò hệ thống chỉ xem"
            description="Chỉ CEO_ADMIN mới được chỉnh quyền của vai trò CEO_ADMIN. Các vai trò hệ thống khác được bảo vệ khỏi thay đổi quyền."
          />
        )}
        <div className="flex justify-between items-center bg-[var(--color-primary-soft)] p-3 rounded-xl border border-[var(--color-border)]">
          <span className="text-xs font-medium text-[var(--color-text)] tabular-nums">
            Đã chọn: <strong>{selectedPermCodes.length}</strong> quyền
          </span>
          <Space>
            <Button
              size="small"
              disabled={isReadOnlySystemRole}
              onClick={() => {
                const allCodes = Object.values(permissionsByModule).flatMap(
                  (list) => list.map((p) => p.code),
                );
                setSelectedPermCodes(allCodes);
              }}
            >
              Chọn tất cả
            </Button>
            <Button
              size="small"
              disabled={isReadOnlySystemRole}
              onClick={() =>
                setSelectedPermCodes(
                  isCeoAdminRole ? [CEO_REQUIRED_PERMISSION_CODE] : [],
                )
              }
            >
              Bỏ chọn hết
            </Button>
          </Space>
        </div>

        {Object.entries(permissionsByModule).map(([moduleName, permList]) => {
          const moduleCodes = permList.map((p) => p.code);
          const isAllSelected = moduleCodes.every((c) =>
            selectedPermCodes.includes(c),
          );
          const isSomeSelected = moduleCodes.some((c) =>
            selectedPermCodes.includes(c),
          );

          return (
            <section
              key={moduleName}
              className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden"
            >
              <div className="flex justify-between items-center px-4 py-2.5 bg-[var(--color-surface-muted)] border-b border-[var(--color-divider)]">
                <span className="font-bold text-[var(--color-text)] text-sm">
                  Phân hệ: {PERMISSION_MODULE_LABELS[moduleName] || moduleName}
                </span>
                <Checkbox
                  className="permission-module-checkbox"
                  checked={isAllSelected}
                  indeterminate={!isAllSelected && isSomeSelected}
                  disabled={isReadOnlySystemRole}
                  onChange={(e) => {
                    if (e.target.checked) {
                      const merged = Array.from(
                        new Set([...selectedPermCodes, ...moduleCodes]),
                      );
                      setSelectedPermCodes(merged);
                    } else {
                      const nextCodes = selectedPermCodes.filter(
                        (c) =>
                          !moduleCodes.includes(c) ||
                          (isCeoAdminRole && c === CEO_REQUIRED_PERMISSION_CODE),
                      );
                      setSelectedPermCodes(nextCodes);
                    }
                  }}
                >
                  <span className="text-xs text-[var(--color-text-muted)]">
                    Chọn cả nhóm
                  </span>
                </Checkbox>
              </div>
              <div className="p-4">
                <Row gutter={[16, 12]}>
                {permList.map((perm) => {
                  const isLockedRequiredPerm =
                    isCeoAdminRole && perm.code === CEO_REQUIRED_PERMISSION_CODE;
                  return (
                    <Col xs={24} sm={12} key={perm.id}>
                      <Checkbox
                        checked={
                          isLockedRequiredPerm ||
                          selectedPermCodes.includes(perm.code)
                        }
                        disabled={isReadOnlySystemRole || isLockedRequiredPerm}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedPermCodes(
                              Array.from(
                                new Set([...selectedPermCodes, perm.code]),
                              ),
                            );
                          } else if (!isLockedRequiredPerm) {
                            setSelectedPermCodes(
                              selectedPermCodes.filter((c) => c !== perm.code),
                            );
                          }
                        }}
                      >
                        <div>
                          <div className="font-semibold text-xs text-[var(--color-text)]">
                            {perm.name}
                          </div>
                          <div className="text-[11px] text-[var(--color-text-soft)] font-mono">
                            {perm.code}
                          </div>
                        </div>
                      </Checkbox>
                    </Col>
                  );
                })}
                </Row>
              </div>
            </section>
          );
        })}
      </div>
    </Modal>
  );
}
