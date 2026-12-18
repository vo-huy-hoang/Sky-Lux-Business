import { http, RequestOptions } from '@/lib/http-transport';
import {
  CustomerItem,
  CustomerContact,
  CreateContactInput,
  UpdateContactInput,
  QueryCustomerParams,
  PaginatedCustomersResponse,
  QueryCustomerActivityParams,
  PaginatedCustomerActivitiesResponse,
  CustomerActivityItem,
} from '@/types/customer';
import { DossierItem, QueryDossierParams, PaginatedDossiersResponse } from '@/types/dossier';
import type {
  DisplayCodeHistoryItem,
  UpdateDisplayCodePayload,
} from '@/lib/display-code';

export const customersService = {
  /**
   * API-CUSTOMER-001: Lấy danh sách khách hàng phân trang và tìm kiếm
   */
  getCustomers: (params?: QueryCustomerParams, options?: RequestOptions): Promise<PaginatedCustomersResponse> => {
    return http.getPaginated<CustomerItem>('/customers', {
      params,
      signal: options?.signal,
    });
  },

  /**
   * API-CUSTOMER-002: Lấy chi tiết khách hàng theo ID
   */
  getCustomer: (id: string, options?: RequestOptions): Promise<CustomerItem> => {
    return http.get<CustomerItem>(`/customers/${id}`, {
      signal: options?.signal,
    });
  },

  /**
   * API-CUSTOMER-003: Tạo khách hàng mới
   */
  createCustomer: (data: Partial<CustomerItem>): Promise<CustomerItem> => {
    return http.post<CustomerItem>('/customers', data);
  },

  /**
   * API-CUSTOMER-004: Cập nhật thông tin khách hàng
   */
  updateCustomer: (id: string, data: Partial<CustomerItem>): Promise<CustomerItem> => {
    return http.patch<CustomerItem>(`/customers/${id}`, data);
  },

  updateCustomerDisplayCode: (
    id: string,
    payload: UpdateDisplayCodePayload,
  ): Promise<CustomerItem> => {
    return http.patch<CustomerItem>(`/customers/${id}/display-code`, payload);
  },

  getCustomerDisplayCodeHistory: (
    id: string,
    options?: RequestOptions,
  ): Promise<{ data: DisplayCodeHistoryItem[] }> => {
    return http.get<{ data: DisplayCodeHistoryItem[] }>(
      `/customers/${id}/display-code-history`,
      { signal: options?.signal },
    );
  },

  /**
   * API-CUSTOMER-005: Xóa khách hàng
   */
  deleteCustomer: (id: string): Promise<void> => {
    return http.delete<void>(`/customers/${id}`);
  },

  /**
   * API-CONTACT-002: Tạo người liên hệ mới cho khách hàng
   */
  createContact: (customerId: string, data: CreateContactInput): Promise<CustomerContact> => {
    return http.post<CustomerContact>(
      `/customers/${customerId}/contacts`,
      data,
    );
  },

  /**
   * API-CONTACT-003: Cập nhật thông tin người liên hệ
   */
  updateContact: (
    customerId: string,
    contactId: string,
    data: UpdateContactInput,
  ): Promise<CustomerContact> => {
    return http.patch<CustomerContact>(
      `/customers/${customerId}/contacts/${contactId}`,
      data,
    );
  },

  /**
   * API-CONTACT-004: Xóa người liên hệ của khách hàng
   */
  deleteContact: (customerId: string, contactId: string): Promise<{ message: string; data?: { deleted: boolean } }> => {
    return http.delete<{ message: string; data?: { deleted: boolean } }>(
      `/customers/${customerId}/contacts/${contactId}`,
    );
  },

  /**
   * API-CONTACT-005: Lấy danh sách hồ sơ tour (Dossiers) liên quan đến khách hàng
   */
  getCustomerDossiers: (
    customerId: string,
    params?: QueryDossierParams,
    options?: RequestOptions,
  ): Promise<PaginatedDossiersResponse> => {
    return http.getPaginated<DossierItem>(`/customers/${customerId}/dossiers`, {
      params,
      signal: options?.signal,
    });
  },

  /**
   * API-CUSTOMER-006: Lấy lịch sử hoạt động của khách hàng
   */
  getCustomerActivities: (
    customerId: string,
    params?: QueryCustomerActivityParams,
    options?: RequestOptions,
  ): Promise<PaginatedCustomerActivitiesResponse> => {
    return http.getPaginated<CustomerActivityItem>(`/customers/${customerId}/activities`, {
      params,
      signal: options?.signal,
    });
  },
};
