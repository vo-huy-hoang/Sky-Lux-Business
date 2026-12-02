import { http, RequestOptions } from '@/lib/http-transport';
import {
  UserItem,
  CreateUserResponse,
  QueryUserParams,
  CreateUserInput,
  UpdateUserInput,
  PaginatedUsersResponse,
} from '@/types/user';

export const usersService = {
  createCeo: (data: CreateCeoUserInput): Promise<CreateUserResponse> => {
    return http.post<CreateUserResponse>('/users/ceo', data);
  },
  getCeoUsers: (params?: QueryUserParams, options?: RequestOptions): Promise<PaginatedUsersResponse> =>
    http.getPaginated<UserItem>('/users/ceos', {
      params,
      signal: options?.signal,
    }),
  updateCeo: (id: string, data: UpdateCeoUserInput): Promise<UserItem> =>
    http.patch<UserItem>(`/users/ceos/${id}`, data),
  deleteCeo: (id: string): Promise<{ message: string; data?: { deleted: boolean } }> =>
    http.delete<{ message: string; data?: { deleted: boolean } }>(`/users/ceos/${id}`),
  /**
   * API-USERS-001: Lấy danh sách người dùng phân trang và lọc
   */
  getUsers: (params?: QueryUserParams, options?: RequestOptions): Promise<PaginatedUsersResponse> => {
    return http.getPaginated<UserItem>('/users', {
      params,
      signal: options?.signal,
    });
  },

  /**
   * API-USERS-002: Lấy chi tiết thông tin người dùng theo ID
   */
  getUser: (id: string, options?: RequestOptions): Promise<UserItem> => {
    return http.get<UserItem>(`/users/${id}`, {
      signal: options?.signal,
    });
  },

  /**
   * API-USERS-003: Tạo người dùng mới
   */
  createUser: (data: CreateUserInput): Promise<CreateUserResponse> => {
    return http.post<CreateUserResponse>('/users', data);
  },

  /**
   * API-USERS-004: Cập nhật thông tin người dùng
   */
  updateUser: (id: string, data: UpdateUserInput): Promise<UserItem> => {
    return http.patch<UserItem>(`/users/${id}`, data);
  },

  /**
   * API-USERS-005: Khóa tài khoản người dùng và thu hồi mọi phiên đăng nhập
   */
  lockUser: (id: string): Promise<{ message: string; data?: UserItem }> => {
    return http.post<{ message: string; data?: UserItem }>(
      `/users/${id}/lock`,
    );
  },

  /**
   * API-USERS-006: Mở khóa tài khoản người dùng
   */
  unlockUser: (id: string): Promise<{ message: string; data?: UserItem }> => {
    return http.post<{ message: string; data?: UserItem }>(
      `/users/${id}/unlock`,
    );
  },

  /**
   * API-USERS-007: Xóa người dùng (Soft delete)
   */
  deleteUser: (id: string): Promise<{ message: string; data?: { deleted: boolean } }> => {
    return http.delete<{ message: string; data?: { deleted: boolean } }>(`/users/${id}`);
  },

  /**
   * API-RBAC-006: Gán vai trò cho nhân viên
   */
  assignRoles: (userId: string, roleIds: string[]) => {
    return http.put<{ message: string }>(`/users/${userId}/roles`, {
      roleIds,
    });
  },
};

export interface CreateCeoUserInput extends Omit<
  CreateUserInput,
  'roleIds' | 'departmentId'
> {
  organizationId: string;
}

export type UpdateCeoUserInput = Omit<
  UpdateUserInput,
  'roleIds' | 'departmentId'
>;
