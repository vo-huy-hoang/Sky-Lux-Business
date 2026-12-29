'use client';

import { useEffect } from 'react';
import { Alert, Button, Spin } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { organizationsService } from '@/services/organizations.service';
import { useAuthStore } from '@/lib/stores/auth-store';
import { useFinancialTaxStore } from '@/lib/stores/financial-tax-store';
import { resolveFinancialTaxRates } from '@/lib/financial-tax-settings';

export function FinancialTaxSettingsSync({
  children,
  required = false,
}: {
  children: React.ReactNode;
  required?: boolean;
}) {
  const organizationId = useAuthStore((state) => state.user?.organizationId);
  const { data, isError, refetch } = useQuery({
    queryKey: ['financial-tax-settings', organizationId],
    queryFn: ({ signal }) => organizationsService.getFinancialTaxSettings({ signal }),
    enabled: Boolean(organizationId),
    refetchOnWindowFocus: true,
    staleTime: 60_000,
  });
  const setRates = useFinancialTaxStore((state) => state.setRates);
  const loadedOrganizationId = useFinancialTaxStore((state) => state.organizationId);

  useEffect(() => {
    if (organizationId && data) {
      setRates(organizationId, resolveFinancialTaxRates(data));
    }
  }, [organizationId, data, setRates]);

  if (required && organizationId && !isError && (!data || loadedOrganizationId !== organizationId)) {
    return <div className="flex min-h-40 items-center justify-center"><Spin /><span className="ml-2 text-sm">Đang tải tham số tài chính</span></div>;
  }

  if (isError || (required && !organizationId)) {
    const warning = <Alert type="warning" showIcon
      message="Không tải được tham số tài chính"
      description="Số liệu tính trên giao diện có thể chưa dùng đúng tỷ lệ của tổ chức."
      action={<Button size="small" onClick={() => void refetch()}>Thử lại</Button>} />;
    return required ? warning : <>{warning}{children}</>;
  }
  return <>{children}</>;
}
