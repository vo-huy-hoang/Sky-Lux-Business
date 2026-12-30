import type { FinancialTaxRates } from '@/lib/financial-tax-settings';
import { http, RequestOptions } from '@/lib/http-transport';
import {
  OrganizationBranding,
  OrganizationItem,
  OrganizationSettingItem,
  OrganizationSettings,
} from '@/types/organization';

export const organizationsService = {
  listOrganizations: (options?: RequestOptions): Promise<OrganizationItem[]> => {
    return http.get<OrganizationItem[]>('/organization/all', {
      signal: options?.signal,
    });
  },

  createOrganization: (data: CreateOrganizationInput): Promise<OrganizationItem> => {
    return http.post<OrganizationItem>('/organization', data);
  },

  updateOrganization: (id: string, data: Partial<OrganizationItem>): Promise<OrganizationItem> =>
    http.patch<OrganizationItem>(`/organization/${id}`, data),

  deleteOrganization: (id: string): Promise<{ deleted: boolean; id: string }> =>
    http.delete<{ deleted: boolean; id: string }>(`/organization/${id}`),

  /**
   * API-ORG-001: Lấy thông tin chi tiết tổ chức/doanh nghiệp
   */
  getProfile: (options?: RequestOptions): Promise<OrganizationItem> => {
    return http.get<OrganizationItem>('/organization', {
      signal: options?.signal,
    });
  },

  /**
   * Lấy tên và logo tùy chỉnh của tổ chức cho các tài liệu xuất PDF (mọi vai trò trong tổ chức)
   */
  getBranding: (options?: RequestOptions): Promise<OrganizationBranding> => {
    return http.get<OrganizationBranding>('/organization/branding', {
      signal: options?.signal,
    });
  },

  /**
   * API-ORG-002: Cập nhật thông tin tổ chức/doanh nghiệp
   */
  updateProfile: (data: Partial<OrganizationItem>): Promise<OrganizationItem> => {
    return http.patch<OrganizationItem>('/organization', data);
  },

  uploadLogo: (file: File): Promise<OrganizationItem> => {
    const body = new FormData();
    body.append('file', file);
    return http.post<OrganizationItem>('/organization/logo', body);
  },

  getFinancialTaxSettings: (options?: RequestOptions): Promise<FinancialTaxRates> => {
    return http.get<FinancialTaxRates>('/organization/financial-tax-settings', {
      signal: options?.signal,
    });
  },

  /**
   * API-ORG-003: Lấy danh sách thiết lập/cấu hình của tổ chức
   */
  getSettings: (options?: RequestOptions): Promise<OrganizationSettings> => {
    return http.get<OrganizationSettings>('/organization/settings', {
      signal: options?.signal,
    });
  },

  /**
   * API-ORG-004: Cập nhật cấu hình tổ chức theo key
   */
  updateSetting: (key: string, value: any): Promise<OrganizationSettingItem> => {
    return http.put<OrganizationSettingItem>(
      `/organization/settings/${key}`,
      {
        value,
      },
    );
  },
};

export type { OrganizationBranding };

export interface CreateOrganizationInput {
  name: string;
  code: string;
  slug: string;
  timezone?: string;
  currency?: string;
  taxCode?: string;
  contactEmail?: string;
  phone?: string;
  address?: string;
  industry?: string;
}
