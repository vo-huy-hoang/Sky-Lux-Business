'use client';

import React, { useMemo } from 'react';
import { ShopOutlined } from '@ant-design/icons';
import { formatMillionsVnd } from '@/lib/formatters';
import { themeTokens } from '@/lib/theme/tokens.config';
import { WidgetErrorBoundary } from '@/components/common/widget-error-boundary';

export interface TopSupplierRow {
  supplierId: string;
  supplierCode?: string | null;
  supplierName: string;
  amount: number;
  dossierCount: number;
}

export interface TopSuppliersCardProps {
  suppliers?: ReadonlyArray<TopSupplierRow> | null;
  title?: string;
  subtitle?: string;
  titleAs?: 'h2' | 'span';
}

export function TopSuppliersCard({
  suppliers = [],
  title = 'Doanh thu Nhà cung cấp',
  subtitle = 'Xếp hạng theo chi phí thuần trong kỳ',
  titleAs = 'span',
}: TopSuppliersCardProps) {
  const supplierRows = useMemo(
    () =>
      (suppliers || [])
        .map((supplier) => ({
          ...supplier,
          amount: Number(supplier.amount || 0),
        }))
        .sort((a, b) => b.amount - a.amount),
    [suppliers],
  );

  const supplierTotal = useMemo(
    () => supplierRows.reduce((sum, supplier) => sum + supplier.amount, 0),
    [supplierRows],
  );
  const highestSupplierAmount = supplierRows[0]?.amount || 0;

  return (
    <WidgetErrorBoundary title={title}>
      <div className="bg-white rounded-xl border border-[var(--color-border)] shadow-[0_1px_3px_rgba(0,0,0,0.03)] flex flex-col h-full overflow-hidden">
        <div className="p-4 border-b border-[var(--color-border)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[var(--color-primary-soft)] text-[var(--color-primary-600)] border border-[var(--color-primary-soft-2)] flex items-center justify-center shrink-0">
                <ShopOutlined className="text-sm" />
              </div>
              {titleAs === 'h2' ? (
                <h2 className="text-[15px] font-bold text-slate-900 m-0 leading-normal">
                  {title}
                </h2>
              ) : (
                <span className="text-[15px] font-bold text-slate-900">
                  {title}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5 ml-9">{subtitle}</p>
          </div>
          <span className="text-[11px] text-slate-400 whitespace-nowrap">
            Top {supplierRows.length} NCC
          </span>
        </div>

        <div className="p-4 flex-1">
          {supplierRows.length > 0 ? (
            <div
              className="space-y-4"
              role="list"
              aria-label="Doanh thu theo nhà cung cấp"
            >
              {supplierRows.map((supplier, index) => {
                const share =
                  supplierTotal > 0 ? (supplier.amount / supplierTotal) * 100 : 0;
                const width =
                  highestSupplierAmount > 0
                    ? (supplier.amount / highestSupplierAmount) * 100
                    : 0;
                const barColor =
                  index === 0
                    ? themeTokens.brand.primary[800]
                    : index === 1
                      ? themeTokens.brand.primary[600]
                      : themeTokens.brand.primary.hoverBorder;
                const amountMillions = formatMillionsVnd(supplier.amount);

                return (
                  <div key={supplier.supplierId} role="listitem" className="group">
                    <div className="flex items-center justify-between gap-3 mb-1.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-md bg-slate-50 border border-slate-100 text-[11px] font-bold text-slate-500 flex items-center justify-center shrink-0">
                          {index + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-slate-800 truncate">
                            {supplier.supplierName}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                            {supplier.supplierCode} · {supplier.dossierCount} hồ sơ
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[13px] font-bold text-slate-900 tabular-nums">
                          {amountMillions} Tr
                        </div>
                        <div className="text-[10px] text-slate-400 tabular-nums">
                          {share.toFixed(1)}%
                        </div>
                      </div>
                    </div>
                    <div
                      className="h-2 rounded-full bg-slate-100 overflow-hidden"
                      role="progressbar"
                      aria-label={`${supplier.supplierName}: ${amountMillions} triệu đồng`}
                      aria-valuenow={Math.round(width)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300 group-hover:brightness-95"
                        style={{ width: `${width}%`, backgroundColor: barColor }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="h-full min-h-[170px] flex flex-col items-center justify-center text-center">
              <ShopOutlined className="text-2xl text-slate-300 mb-2" />
              <p className="text-sm text-slate-400">
                Chưa có dữ liệu nhà cung cấp trong kỳ
              </p>
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500">
            Tổng nhóm đang hiển thị
          </span>
          <span className="text-sm font-bold text-[var(--color-primary-600)] tabular-nums">
            {formatMillionsVnd(supplierTotal)} Tr
          </span>
        </div>
      </div>
    </WidgetErrorBoundary>
  );
}
