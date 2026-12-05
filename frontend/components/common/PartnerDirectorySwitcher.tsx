'use client';

import React from 'react';
import { Segmented, Space, Tag } from 'antd';
import { ShopOutlined, TeamOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { customersService } from '@/services/customers.service';
import { suppliersService } from '@/services/suppliers.service';
import { queryKeys } from '@/lib/query-keys';

export type PartnerDirectoryTab = 'customers' | 'suppliers';

export interface PartnerDirectorySwitcherProps {
  /** Tab đang được chọn */
  activeTab: PartnerDirectoryTab;
  /** Callback khi người dùng chuyển giữa Khách hàng và Nhà cung cấp */
  onChange: (nextTab: PartnerDirectoryTab) => void;
  /**
   * Tổng số khách hàng.
   * - `number`: hiển thị trực tiếp
   * - `null`: component cha đang tải/lỗi, không tự gọi thêm query
   * - `undefined`: tự động tải số lượng nhẹ từ API
   */
  customerTotal?: number | null;
  /**
   * Tổng số nhà cung cấp.
   * - `number`: hiển thị trực tiếp
   * - `null`: component cha đang tải/lỗi, không tự gọi thêm query
   * - `undefined`: tự động tải số lượng nhẹ từ API
   */
  supplierTotal?: number | null;
}

/**
 * Thanh chuyển đổi danh mục Khách hàng ↔ Nhà cung cấp dùng chung.
 * Áp dụng chuẩn Segmented có icon + badge đếm số trên nền trắng có viền
 * tương tự trang Hồ sơ để cả 2 tab luôn dễ nhận diện ngang hàng.
 */
export function PartnerDirectorySwitcher({
  activeTab,
  onChange,
  customerTotal,
  supplierTotal,
}: PartnerDirectorySwitcherProps) {
  const { data: customerCountData } = useQuery({
    queryKey: queryKeys.customers.list({ page: 1, limit: 1 }),
    queryFn: ({ signal }) =>
      customersService.getCustomers({ page: 1, limit: 1 }, { signal }),
    enabled: customerTotal === undefined,
  });

  const { data: supplierCountData } = useQuery({
    queryKey: queryKeys.suppliers.list({ page: 1, limit: 1 }),
    queryFn: ({ signal }) =>
      suppliersService.getSuppliers({ page: 1, limit: 1 }, { signal }),
    enabled: supplierTotal === undefined,
  });

  const resolvedCustomerTotal =
    typeof customerTotal === 'number'
      ? customerTotal
      : customerTotal === null
        ? undefined
        : (customerCountData?.meta?.summary?.total ?? customerCountData?.meta?.total);

  const resolvedSupplierTotal =
    typeof supplierTotal === 'number'
      ? supplierTotal
      : supplierTotal === null
        ? undefined
        : supplierCountData?.meta?.total;

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-3">
      <Segmented
        className="skylux-directory-segmented"
        aria-label="Chuyển danh mục Khách hàng và Nhà cung cấp"
        value={activeTab}
        onChange={(value) => onChange(value as PartnerDirectoryTab)}
        options={[
          {
            value: 'customers',
            label: (
              <Space size={6} className="px-2.5 py-1">
                <TeamOutlined
                  aria-hidden="true"
                  className="text-[var(--color-primary-700)]"
                />
                <span className="font-semibold">Khách hàng</span>
                {typeof resolvedCustomerTotal === 'number' && (
                  <Tag className="ml-0.5 mr-0 border-0 bg-[var(--color-primary-soft)] text-[var(--color-primary-800)] font-bold rounded-full px-2 py-0.5">
                    {resolvedCustomerTotal}
                  </Tag>
                )}
              </Space>
            ),
          },
          {
            value: 'suppliers',
            label: (
              <Space size={6} className="px-2.5 py-1">
                <ShopOutlined
                  aria-hidden="true"
                  className="text-[var(--color-info-strong)]"
                />
                <span className="font-semibold">Nhà cung cấp</span>
                {typeof resolvedSupplierTotal === 'number' && (
                  <Tag
                    className={`ml-0.5 mr-0 border-0 font-bold rounded-full px-2 py-0.5 ${
                      resolvedSupplierTotal > 0
                        ? 'bg-[var(--color-info-soft)] text-[var(--color-info-strong)]'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {resolvedSupplierTotal}
                  </Tag>
                )}
              </Space>
            ),
          },
        ]}
      />

      <span className="hidden sm:inline text-xs text-[var(--color-text-muted)]">
        Chuyển đổi nhanh giữa danh mục Khách hàng và Nhà cung cấp
      </span>
    </div>
  );
}
