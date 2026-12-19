import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customersService } from '@/services/customers.service';
import { queryKeys } from '@/lib/query-keys';
import {
  CustomerItem,
  QueryCustomerParams,
  QueryCustomerActivityParams,
} from '@/types/customer';
import type {
  DisplayCodeHistoryItem,
  UpdateDisplayCodePayload,
} from '@/lib/display-code';
import { message } from 'antd';

/**
 * Deep Hook: Lấy danh sách khách hàng phân trang và tìm kiếm
 */
export function useCustomersList(params?: QueryCustomerParams) {
  const query = useQuery({
    queryKey: queryKeys.customers.list(params),
    queryFn: ({ signal }) => customersService.getCustomers(params, { signal }),
  });

  const raw = query.data;
  const customers: CustomerItem[] = Array.isArray(raw) ? raw : (raw?.data ?? []);
  const total: number = Array.isArray(raw) ? raw.length : (raw?.meta?.total ?? 0);

  return {
    ...query,
    customers,
    total,
  };
}

/**
 * Deep Hook: Lấy chi tiết khách hàng theo ID
 */
export function useCustomerDetail(id?: string | null) {
  return useQuery({
    queryKey: queryKeys.customers.detail(id || ''),
    queryFn: ({ signal }) => customersService.getCustomer(id!, { signal }),
    enabled: Boolean(id),
  });
}

/**
 * Deep Hook: Lịch sử hoạt động của một khách hàng
 */
export function useCustomerActivities(
  id?: string | null,
  params?: QueryCustomerActivityParams,
) {
  return useQuery({
    queryKey: queryKeys.customers.activities(id || '', params),
    queryFn: ({ signal }) =>
      customersService.getCustomerActivities(id!, params, { signal }),
    enabled: Boolean(id),
  });
}

/**
 * Deep Hook: Các thao tác khách hàng (Tạo, Sửa, Xóa)
 */
export function useCustomerMutations() {
  const queryClient = useQueryClient();

  const invalidateCustomers = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
  };

  const createMutation = useMutation({
    mutationFn: (data: Partial<CustomerItem>) => customersService.createCustomer(data),
    onSuccess: () => {
      message.success('Đã thêm khách hàng mới thành công');
      invalidateCustomers();
    },
    onError: (err: any) => {
      message.error(err.message || 'Lỗi khi tạo khách hàng');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<CustomerItem> }) =>
      customersService.updateCustomer(id, data),
    onSuccess: () => {
      message.success('Đã cập nhật thông tin khách hàng thành công');
      invalidateCustomers();
    },
    onError: (err: any) => {
      message.error(err.message || 'Lỗi khi cập nhật khách hàng');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => customersService.deleteCustomer(id),
    onSuccess: () => {
      message.success('Đã xóa khách hàng thành công');
      invalidateCustomers();
    },
    onError: (err: any) => {
      message.error(err.message || 'Lỗi khi xóa khách hàng');
    },
  });

  return {
    createCustomer: createMutation.mutateAsync,
    isCreating: createMutation.isPending,
    updateCustomer: updateMutation.mutateAsync,
    isUpdating: updateMutation.isPending,
    deleteCustomer: deleteMutation.mutateAsync,
    isDeleting: deleteMutation.isPending,
  };
}

export function useCustomerDisplayCodeHistory(
  customerId?: string | null,
  options?: { enabled?: boolean },
) {
  return useQuery<DisplayCodeHistoryItem[]>({
    queryKey: queryKeys.customers.displayCodeHistory(customerId || ''),
    queryFn: ({ signal }) =>
      customersService.getCustomerDisplayCodeHistory(customerId!, { signal }),
    enabled: Boolean(customerId) && (options?.enabled ?? true),
  });
}

export function useUpdateCustomerDisplayCode() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateDisplayCodePayload;
    }) => customersService.updateCustomerDisplayCode(id, payload),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.customers.detail(variables.id),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.customers.displayCodeHistory(variables.id),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.dossiers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.estimates.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboards.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.approvals.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.imports.all });
    },
  });
}
