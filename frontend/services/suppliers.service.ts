import { http, RequestOptions } from '@/lib/http-transport';
import {
  SupplierItem,
  CreateSupplierInput,
  BatchCreateSuppliersInput,
  BatchCreateSuppliersResponse,
  UpdateSupplierInput,
  QuerySupplierParams,
  PaginatedSuppliersResponse,
  QuerySupplierDossiersParams,
  PaginatedSupplierDossiersResponse,
  SupplierDossierHistoryItem,
} from '@/types/supplier';

export const suppliersService = {
  /**
   * API-SUPPLIER-001: Lấy danh sách nhà cung cấp phân trang và tìm kiếm
   */
  getSuppliers: (params?: QuerySupplierParams, options?: RequestOptions): Promise<PaginatedSuppliersResponse> => {
    return http.getPaginated<SupplierItem>('/suppliers', {
      params,
      signal: options?.signal,
    });
  },

  /**
   * API-SUPPLIER-002: Lấy chi tiết nhà cung cấp theo ID
   */
  getSupplier: (id: string, options?: RequestOptions): Promise<SupplierItem> => {
    return http.get<SupplierItem>(`/suppliers/${id}`, {
      signal: options?.signal,
    });
  },

  /**
   * API-SUPPLIER-003: Tạo nhà cung cấp mới
   */
  createSupplier: (data: CreateSupplierInput): Promise<SupplierItem> => {
    return http.post<SupplierItem>('/suppliers', data);
  },

  /**
   * API-SUPPLIER-BATCH: Nhập hàng loạt nhà cung cấp trong 1 giao dịch
   */
  batchCreateSuppliers: (data: BatchCreateSuppliersInput): Promise<BatchCreateSuppliersResponse> => {
    return http.post<BatchCreateSuppliersResponse>(
      '/suppliers/batch',
      data,
    );
  },

  /**
   * API-SUPPLIER-004: Cập nhật thông tin nhà cung cấp
   */
  updateSupplier: (id: string, data: UpdateSupplierInput): Promise<SupplierItem> => {
    return http.patch<SupplierItem>(`/suppliers/${id}`, data);
  },

  /**
   * API-SUPPLIER-005: Xóa nhà cung cấp
   */
  deleteSupplier: (id: string): Promise<void> => {
    return http.delete<void>(`/suppliers/${id}`);
  },

  /**
   * API-SUPPLIER-006: Lấy lịch sử các tour đã cung ứng của nhà cung cấp
   */
  getSupplierDossiers: (
    id: string,
    params?: QuerySupplierDossiersParams,
    options?: RequestOptions,
  ): Promise<PaginatedSupplierDossiersResponse> => {
    return http.getPaginated<SupplierDossierHistoryItem>(
      `/suppliers/${id}/dossiers`,
      {
        params,
        signal: options?.signal,
      },
    );
  },
};
