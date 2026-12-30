"use client";

import { useFinancialTaxRates } from '@/lib/stores/financial-tax-store';
import React from "react";
import { CalculatorOutlined } from "@ant-design/icons";
import type { ImportSummary } from "../../hooks/useImportValidation";
import { formatVND } from "./formatters";

export interface ImportCostSummaryTableProps {
  summary: ImportSummary;
}

export const ImportCostSummaryTable: React.FC<ImportCostSummaryTableProps> = ({
  summary,
}) => {
  const rates = useFinancialTaxRates();
  return (
    <div className="border border-slate-200/90 rounded-2xl p-4 bg-white shadow-xs overflow-hidden">
      <div className="pb-3 mb-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalculatorOutlined className="text-emerald-700 text-sm" />
          <h3 className="text-xs font-bold text-slate-900 mb-0 uppercase tracking-tight">
            Bảng 3: Tổng hợp chi phí & Lợi nhuận gộp
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
            Lợi nhuận gộp: {formatVND(summary.total.grossProfit)} đ (
            {summary.profitMargin})
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50/90 text-slate-700 font-bold text-[11px] uppercase tracking-wider border-b border-slate-200">
              <th className="py-2.5 px-3 text-left font-bold">
                Phân loại dịch vụ
              </th>
              <th className="py-2.5 px-3 text-right font-bold">Doanh thu</th>
              <th className="py-2.5 px-3 text-right font-bold">DT thuần</th>
              <th className="py-2.5 px-3 text-right font-bold">Chi phí</th>
              <th className="py-2.5 px-3 text-right font-bold">
                Chi phí thuần
              </th>
              <th className="py-2.5 px-3 text-right font-bold">
                Lợi nhuận gộp
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-800">
            <tr className="hover:bg-slate-50/70">
              <td className="py-2.5 px-3 font-semibold text-slate-800">
                Dịch vụ {rates.costVatPercent}%
              </td>
              <td className="py-2.5 px-3 text-right font-mono">
                {formatVND(summary.service10.customerRevenue)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono">
                {formatVND(summary.service10.netRevenue)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono">
                {formatVND(summary.service10.cost)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono">
                {formatVND(summary.service10.netCost)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                {formatVND(summary.service10.grossProfit)}
              </td>
            </tr>
            <tr className="hover:bg-slate-50/70">
              <td className="py-2.5 px-3 font-semibold text-slate-800">
                Dịch vụ 0%
              </td>
              <td className="py-2.5 px-3 text-right font-mono">
                {formatVND(summary.service0.customerRevenue)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono">
                {formatVND(summary.service0.netRevenue)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono">
                {formatVND(summary.service0.cost)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono">
                {formatVND(summary.service0.netCost)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-600">
                {formatVND(summary.service0.grossProfit)}
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="bg-emerald-50/70 font-bold border-t-2 border-emerald-300 text-slate-900">
              <td className="py-2.5 px-3 uppercase text-xs text-emerald-950 font-bold">
                TỔNG CỘNG
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-extrabold text-emerald-950">
                {formatVND(summary.total.customerRevenue)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-extrabold text-emerald-950">
                {formatVND(summary.total.netRevenue)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-extrabold text-slate-900">
                {formatVND(summary.total.cost)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-extrabold text-slate-900">
                {formatVND(summary.total.netCost)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-extrabold text-emerald-800 text-sm">
                {formatVND(summary.total.grossProfit)} đ
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
