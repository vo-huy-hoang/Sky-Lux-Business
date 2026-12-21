'use client';

import React, { useEffect } from 'react';
import {
  Alert,
  App,
  Modal,
  Card,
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
import { queryKeys } from '@/lib/query-keys';

const PERMISSION_MODULE_LABELS: Record<string, string> = {
  CUSTOMER: 'Khách hàng',
  SUPPLIER: 'Nhà cung cấp',
  TRASH: 'Thùng rác',
};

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


  // 1. Fetch All Permissions
  const { data: permsData } = useQuery({
    queryKey: queryKeys.users.permissions(),
    queryFn: ({ signal }) => rbacService.getPermissions({ limit: 150 }, { signal }),
  });
  const permissionsByModule = (permsData || [])
    .filter(
      (permission) =>
        ![
          'customer.manage',
          'customer.manage.all',
          'customer.view.all',
          'supplier.manage',
          'supplier.manage.all',
        ].includes(permission.code),
    )
    .reduce<Record<string, PermissionItem[]>>(
    (groups, permission) => {
      const moduleName = permission.module || 'OTHER';
      groups[moduleName] = [...(groups[moduleName] || []), permission];
      return groups;
    },
    {},
    );

  // 2. Fetch Detailed Role Permissions
  const selectedRoleId = selectedRoleForPerms?.id;
  const isReadOnlySystemRole = Boolean(
    selectedRoleForPerms?.isSystem && selectedRoleForPerms.code !== 'CEO_ADMIN',
  );
  const { data: detailedRole } = useQuery({
    queryKey: queryKeys.users.roleDetail(selectedRoleId || undefined),
    queryFn: ({ signal }) => rbacService.getRole(selectedRoleId!, { signal }),
    enabled: !!selectedRoleId,
  });

  // Sync detailed permission codes to store state when details query loads
  useEffect(() => {
    if (detailedRole) {
      const codes = detailedRole.permissions?.map((p) => p.code) || [];
      setSelectedPermCodes(codes);
    }
  }, [detailedRole, setSelectedPermCodes]);

  const assignPermsMutation = useMutation({
    mutationFn: async ({ roleId, codes }: { roleId: string; codes: string[] }) => {
      const permissionsByCode = new Map(
        (permsData || []).map((permission) => [permission.code, permission]),
      );
      return rbacService.assignRolePermissions(
        roleId,
        codes.flatMap((code) => {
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
          <div className="text-base font-bold text-slate-800">
            Phân quyền cho vai trò: {selectedRoleForPerms?.name}
          </div>
          <div className="text-xs text-slate-600 font-mono font-normal">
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
            description="CEO_ADMIN có thể chỉnh quyền của vai trò CEO_ADMIN. Các vai trò hệ thống khác vẫn được bảo vệ khỏi thay đổi quyền."
          />
        )}
        <div className="flex justify-between items-center bg-blue-50 p-3 rounded-xl border border-blue-100">
          <span className="text-xs font-medium text-blue-900">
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
              onClick={() => setSelectedPermCodes([])}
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
            <Card
              key={moduleName}
              size="small"
              title={
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-800 text-sm">
                    Phân hệ: {PERMISSION_MODULE_LABELS[moduleName] || moduleName}
                  </span>
                  <Checkbox
                    className="permission-module-checkbox"
                    checked={isSomeSelected}
                    disabled={isReadOnlySystemRole}
                    onChange={() => {
                      if (isAllSelected) {
                        setSelectedPermCodes(
                          selectedPermCodes.filter(
                            (c) => !moduleCodes.includes(c),
                          ),
                        );
                      } else {
                        const merged = Array.from(
                          new Set([...selectedPermCodes, ...moduleCodes]),
                        );
                        setSelectedPermCodes(merged);
                      }
                    }}
                  >
                    <span className="text-xs">Chọn cả nhóm</span>
                  </Checkbox>
                </div>
              }
              className="border-slate-200 shadow-2xs"
            >
              <Row gutter={[16, 12]}>
                {permList.map((perm) => (
                  <Col xs={24} sm={12} key={perm.id}>
                    <Checkbox
                      checked={selectedPermCodes.includes(perm.code)}
                      disabled={isReadOnlySystemRole}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedPermCodes([...selectedPermCodes, perm.code]);
                        } else {
                          setSelectedPermCodes(
                            selectedPermCodes.filter((c) => c !== perm.code),
                          );
                        }
                      }}
                    >
                      <div>
                        <div className="font-semibold text-xs text-slate-800">
                          {perm.name}
                        </div>
                        <div className="text-xs text-slate-600 font-mono">
                          {perm.code}
                        </div>
                      </div>
                    </Checkbox>
                  </Col>
                ))}
              </Row>
            </Card>
          );
        })}
      </div>
    </Modal>
  );
}
