import { FINANCIAL_TAX_SETTING_KEY, resolveFinancialTaxRates } from '@/lib/financial-tax-settings';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { organizationsService } from '@/services/organizations.service';
import { queryKeys } from '@/lib/query-keys';
import { OrganizationItem } from '@/types/organization';

/**
 * Hook lấy thông tin chi tiết tổ chức
 */
export function useOrganizationProfile() {
  return useQuery({
    queryKey: queryKeys.organizations.profile(),
    queryFn: ({ signal }) => organizationsService.getProfile({ signal }),
  });
}

/**
 * Hook cập nhật thông tin tổ chức
 */
export function useUpdateOrganizationProfile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: Partial<OrganizationItem>) =>
      organizationsService.updateProfile(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.organizations.profile() });
    },
  });
}

export function useUploadOrganizationLogo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => organizationsService.uploadLogo(file),
    onSuccess: (organization) => {
      queryClient.setQueryData(queryKeys.organizations.profile(), organization);
    },
  });
}

/**
 * Hook lấy danh sách cấu hình/thiết lập tổ chức
 */
export function useOrganizationSettings() {
  const organizationId = useAuthStore((state) => state.user?.organizationId);
  return useQuery({
    queryKey: [...queryKeys.organizations.settings(), organizationId],
    queryFn: ({ signal }) => organizationsService.getSettings({ signal }),
  });
}

/**
 * Hook cập nhật cấu hình theo key
 */
export function useUpdateOrganizationSetting() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ key, value }: { key: string; value: any }) =>
      organizationsService.updateSetting(key, value),
    onSuccess: (setting) => {
      const key = [...queryKeys.organizations.settings(), setting.organizationId];
      queryClient.setQueryData<Record<string, unknown>>(key, (previous) => ({
        ...previous,
        [setting.key]: setting.value,
      }));
      if (setting.key === FINANCIAL_TAX_SETTING_KEY) {
        queryClient.setQueryData(
          ['financial-tax-settings', setting.organizationId],
          resolveFinancialTaxRates(setting.value),
        );
        queryClient.invalidateQueries({
          predicate: (query) => query.queryKey[0] !== 'financial-tax-settings' &&
            query.queryKey[0] !== 'organizations',
          refetchType: 'active',
        });
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.organizations.settings() });
    },
  });
}

