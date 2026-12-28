import { http, RequestOptions } from '@/lib/http-transport';
import { LoginResponse, RefreshTokenResponse } from '@/types/auth';

export interface AuthMeResponse {
  id: string;
  email: string;
  fullName: string;
  employeeCode: string;
  organizationId: string;
  organization?: { id?: string; name: string; code?: string };
  departmentId?: string;
  department?: { id?: string; name: string };
  roles: Array<string | { id?: string; code?: string; name?: string }>;
  permissions: string[];
  phone?: string;
  avatarUrl?: string;
  status?: string;
  twoFactorEnabled: boolean;
  mustChangePassword?: boolean;
  notificationPreferences?: {
    taskAssignments?: boolean;
    dossierUpdates?: boolean;
    systemAlerts?: boolean;
    paymentReminders?: boolean;
    appointmentReminders?: boolean;
    [key: string]: any;
  };
  twoFactorSecret?: string;
  qrCodeUrl?: string;
  recoveryCodes?: string[];
}

export interface UpdateUserSettingsPayload {
  fullName?: string;
  phone?: string;
  avatarUrl?: string;
  notificationPreferences?: Partial<AuthMeResponse['notificationPreferences']>;
}

export const authService = {
  login: (
    data: { email: string; password: string },
    options?: RequestOptions,
  ): Promise<LoginResponse> =>
    http.post<LoginResponse>('/auth/login', data, {
      signal: options?.signal,
    }),

  logout: (options?: RequestOptions): Promise<null> =>
    http.post<null>(
      '/auth/logout',
      {},
      { signal: options?.signal },
    ),

  refreshToken: (options?: RequestOptions): Promise<RefreshTokenResponse> =>
    http.post<RefreshTokenResponse>(
      '/auth/refresh',
      {},
      { signal: options?.signal },
    ),

  getMe: (options?: RequestOptions): Promise<AuthMeResponse> =>
    http.get<AuthMeResponse>('/auth/me', { signal: options?.signal }),

  updateProfile: (data: {
    fullName: string;
    phone?: string;
    avatarUrl?: string;
  }): Promise<AuthMeResponse> => http.patch<AuthMeResponse>('/auth/me', data),

  updateSettings: (data: UpdateUserSettingsPayload): Promise<AuthMeResponse> =>
    http.patch<AuthMeResponse>('/auth/me/settings', data),

  changePassword: (data: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ message?: string; user?: LoginResponse['user'] } | null> =>
    http.post<{ message?: string; user?: LoginResponse['user'] } | null>(
      '/auth/change-password',
      data,
    ),
};
