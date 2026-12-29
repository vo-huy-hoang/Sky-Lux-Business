'use client';

import { useFinancialTaxRates } from '@/lib/stores/financial-tax-store';
import React, { memo } from 'react';
import { Input, InputNumber, Select, Button, Tooltip } from 'antd';
import {
  DeleteOutlined,
  WarningFilled,
  CloseCircleFilled,
} from '@ant-design/icons';
import {
  EditableCostRow,
  calculateCostRowAmount,
} from '../validation/estimate-validator';
import { SupplierOptionItem } from '../utils/supplier-options';
import { SupplierCategorySelect } from '@/components/suppliers/SupplierCategorySelect';
import { formatCurrency as formatCurrencyBase } from '@/lib/financial-calculations';

function formatRowCurrency(amount?: number | string) {
  return formatCurrencyBase(amount, { showSymbol: false });
}

export interface EstimateCostRowItemProps {
  row: EditableCostRow;
  type: 'vat' | 'novat';
  displayStt?: number;
  sectionTitle?: string;
  supplierOptions: SupplierOptionItem[];
  onSearchSuppliers?: (keyword: string) => Promise<SupplierOptionItem[]>;
  onCellChange: (id: string, patch: Partial<EditableCostRow>) => void;
  onDeleteRow: (id: string) => void;
}

export const EstimateCostRowItem = memo<EstimateCostRowItemProps>(
  ({
    row,
    type,
    displayStt,
    sectionTitle,
    supplierOptions,
    onSearchSuppliers,
    onCellChange,
    onDeleteRow,
  }) => {
    const { costVatPercent } = useFinancialTaxRates();
    const rowTotal = calculateCostRowAmount(row);
    const isWarning = row.status === 'WARNING';
    const isError = row.status === 'ERROR';

    const hoverBg = isError
      ? 'bg-rose-50/50 hover:bg-rose-50/80'
      : isWarning
        ? 'bg-amber-50/40 hover:bg-amber-50/70'
        : type === 'vat'
          ? 'hover:bg-sky-50/40 bg-white'
          : 'hover:bg-amber-50/40 bg-white';

    return (
      <tr
        id={`cost-row-${row.id}`}
        className={`transition-colors duration-150 ${hoverBg}`}
      >
        <td className="py-2.5 px-2 text-center text-slate-500 font-medium border-r border-slate-200">
          {displayStt ?? row.stt}
        </td>
        <td className="py-2.5 px-2 border-r border-slate-200">
          <Input
            size="small"
            value={row.description}
            onChange={(event) =>
              onCellChange(row.id, { description: event.target.value })
            }
            placeholder="Mô tả dịch vụ chi phí..."
            className="h-7 rounded-md border-slate-200 text-xs font-medium text-slate-800 hover:border-slate-300 focus:border-emerald-600"
          />
        </td>
        <td className="py-2.5 px-2 border-r border-slate-200">
          <SupplierCategorySelect
            supplierId={row.supplierId}
            supplierName={row.supplierName}
            categoryTitle={sectionTitle || row.categoryTitle}
            defaultOptions={supplierOptions}
            onSearchSuppliers={onSearchSuppliers}
            onChange={(selection) => onCellChange(row.id, selection)}
          />
        </td>
        <td className="py-2.5 px-1.5 text-center border-r border-slate-200">
          <InputNumber<number>
            size="small"
            min={0}
            value={row.quantity}
            onChange={(value) =>
              onCellChange(row.id, { quantity: value ?? 0, sourceAmount: null })
            }
            controls={false}
            className="w-14 h-7 rounded-md border-slate-200 font-mono text-xs font-semibold [&_input]:text-center"
          />
        </td>
        <td className="py-2.5 px-1.5 text-center border-r border-slate-200">
          <InputNumber<number>
            size="small"
            min={0}
            value={row.multiplier}
            onChange={(value) =>
              onCellChange(row.id, { multiplier: value ?? 0, sourceAmount: null })
            }
            controls={false}
            className="w-14 h-7 rounded-md border-slate-200 font-mono text-xs font-semibold [&_input]:text-center"
          />
        </td>
        <td className="py-2.5 px-1.5 text-center border-r border-slate-200">
          <Input
            size="small"
            value={row.unit}
            onChange={(e) => onCellChange(row.id, { unit: e.target.value })}
            className="w-12 h-7 rounded-md border-slate-200 text-center text-xs font-medium"
          />
        </td>
        <td className="py-2.5 px-2 text-right border-r border-slate-200">
          <InputNumber<number>
            size="small"
            value={row.unitPrice}
            onChange={(val) =>
              onCellChange(row.id, {
                unitPrice: val ?? 0,
                sourceAmount: null,
              })
            }
            formatter={(value) =>
              value !== undefined && value !== null
                ? `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
                : ''
            }
            parser={(displayValue) =>
              displayValue ? Number(displayValue.replace(/\D/g, '')) : 0
            }
            controls={false}
            className={`w-full text-right font-mono font-medium text-xs h-7 rounded-md [&_input]:text-right ${
              isError
                ? 'border-rose-400 bg-rose-50/50 text-rose-900 focus:border-rose-500'
                : isWarning
                  ? 'border-amber-400 bg-amber-50/50 text-amber-900 focus:border-amber-500'
                  : 'border-slate-200 text-slate-800'
            }`}
          />
        </td>
        <td className="py-2.5 px-1.5 text-center border-r border-slate-200">
          <Select
            size="small"
            value={row.vatRate}
            onChange={(val) =>
              onCellChange(row.id, { vatRate: val })
            }
            className="w-14 text-xs"
            options={Array.from(new Set([0, 8, 10, costVatPercent, row.vatRate]))
              .sort((a, b) => a - b)
              .map((value) => ({ label: String(value), value }))}
          />
        </td>
        <td className="py-2.5 px-2.5 text-right font-mono font-semibold text-slate-900 border-r border-slate-200">
          {formatRowCurrency(rowTotal)}
        </td>
        <td className="py-2.5 px-2 border-r border-slate-200">
          <Input
            size="small"
            value={row.note}
            onChange={(e) => onCellChange(row.id, { note: e.target.value })}
            placeholder="Ghi chú chi phí..."
            className="h-7 rounded-md border-slate-200 text-xs font-normal text-slate-600 hover:border-slate-300 focus:border-emerald-600"
          />
        </td>
        <td className="py-2.5 px-2 text-center">
          <div className="flex items-center justify-between gap-1">
            <div className="min-w-0 flex-1">
              {row.status === 'VALID' && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Hợp lệ
                </span>
              )}
              {row.status === 'WARNING' && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 truncate"
                  title={row.warningMessage || 'Cảnh báo dữ liệu'}
                >
                  <WarningFilled className="text-[10px]" />
                  Cảnh báo
                </span>
              )}
              {row.status === 'ERROR' && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 truncate"
                  title={row.warningMessage || 'Lỗi dữ liệu'}
                >
                  <CloseCircleFilled className="text-[10px]" />
                  Lỗi
                </span>
              )}
            </div>
            <Tooltip title="Xóa dòng chi phí này">
              <Button
                type="text"
                size="small"
                danger
                icon={<DeleteOutlined className="text-[11px]" />}
                onClick={() => onDeleteRow(row.id)}
                className="h-6 w-6 p-0 text-slate-400 hover:text-red-600 hover:bg-red-50"
              />
            </Tooltip>
          </div>
        </td>
      </tr>
    );
  },
  (prev, next) => {
    return (
      prev.type === next.type &&
      prev.row.id === next.row.id &&
      prev.row.stt === next.row.stt &&
      prev.displayStt === next.displayStt &&
      prev.sectionTitle === next.sectionTitle &&
      prev.row.description === next.row.description &&
      prev.row.supplierName === next.row.supplierName &&
      prev.row.supplierId === next.row.supplierId &&
      prev.row.quantity === next.row.quantity &&
      prev.row.multiplier === next.row.multiplier &&
      prev.row.unit === next.row.unit &&
      prev.row.unitPrice === next.row.unitPrice &&
      prev.row.vatRate === next.row.vatRate &&
      prev.row.note === next.row.note &&
      prev.row.status === next.row.status &&
      prev.row.warningMessage === next.row.warningMessage &&
      prev.supplierOptions === next.supplierOptions &&
      prev.onSearchSuppliers === next.onSearchSuppliers &&
      prev.onCellChange === next.onCellChange &&
      prev.onDeleteRow === next.onDeleteRow
    );
  },
);

EstimateCostRowItem.displayName = 'EstimateCostRowItem';
