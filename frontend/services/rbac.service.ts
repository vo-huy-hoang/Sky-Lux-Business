import { http, RequestOptions } from '@/lib/http-transport';

export interface RolePermissionItem {
  id: string;
  code: string;
  name: string;
  module?: string;
  scope?: string;
}

export interface RoleItem {
  id: string;
  code: string;
  name: string;
  description?: string;
  isSystem: boolean;
  permissionCount: number;
  permissions?: RolePermissionItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PermissionItem {
  id: string;
  code: string;
  name: string;
  module?: string;
  description?: string;
  createdAt: string;
}

export interface UserItem {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  status: string;
  department?: { id: string; name: string };
  roles: Array<{ id: string; code: string; name: string }>;
  createdAt: string;
}

type BackendRole = Omit<RoleItem, 'permissionCount' | 'permissions'> & {
  rolePermissions?: Array<{
    scope?: string;
    permission?: RolePermissionItem;
  }>;
};

const toRoleItem = (role: BackendRole): RoleItem => ({
  ...role,
  permissionCount: role.rolePermissions?.length || 0,
  permissions: role.rolePermissions
    ?.filter((rolePermission) => rolePermission.permission)
    .map((rolePermission) => ({
      ...rolePermission.permission!,
      scope: rolePermission.scope,
    })),
});

export const rbacService = {
  // Roles APIs (API-RBAC-001, 002, 003, 005)
  getRoles: (
    params?: { page?: number; limit?: number; search?: string },
    options?: RequestOptions,
  ): Promise<RoleItem[]> => {
    return http
      .get<BackendRole[]>('/roles', { params, signal: options?.signal })
      .then((roles) => roles.map(toRoleItem));
  },

  getRole: (id: string, options?: RequestOptions): Promise<RoleItem> => {
    return http
      .get<BackendRole>(`/roles/${id}`, { signal: options?.signal })
      .then(toRoleItem);
  },

  createRole: (data: {
    code: string;
    name: string;
    description?: string;
    permissionCodes?: string[];
  }): Promise<RoleItem> => {
    return http.post<BackendRole>('/roles', data).then(toRoleItem);
  },

  updateRole: (
    id: string,
    data: {
      name?: string;
      description?: string;
      permissionCodes?: string[];
    },
  ): Promise<RoleItem> => {
    return http
      .patch<BackendRole>(`/roles/${id}`, data)
      .then(toRoleItem);
  },

  deleteRole: (id: string, force = false): Promise<{ message: string }> =>
    http.delete<{ message: string }>(`/roles/${id}`, {
      params: force ? { force: true } : undefined,
    }),

  assignRolePermissions: (
    id: string,
    permissions: Array<{ permissionId: string; scope: 'OWN' | 'TEAM' | 'ALL' }>,
  ): Promise<{ message: string }> => {
    return http.put<{ message: string }>(`/roles/${id}/permissions`, {
      permissions,
    });
  },

  // Permissions API (API-RBAC-004)
  getPermissions: (
    params?: {
      page?: number;
      limit?: number;
      search?: string;
      module?: string;
    },
    options?: RequestOptions,
  ): Promise<PermissionItem[]> => {
    return http.get<PermissionItem[]>('/permissions', {
      params,
      signal: options?.signal,
    });
  },

  assignUserRoles: (userId: string, roleIds: string[]): Promise<{ message: string }> => {
    return http.put<{ message: string }>(`/users/${userId}/roles`, { roleIds });
  },
};
