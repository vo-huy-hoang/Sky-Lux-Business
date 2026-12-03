"use client";

import React from "react";
import {
  BarChartOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import type { ValidatedLine } from "../../hooks/useImportValidation";
import { formatVND } from "./formatters";

export interface ImportRevenuePreviewTableProps {
  rows: ValidatedLine[];
  totalPax: number;
  totalRevenue: number;
}

export const ImportRevenuePreviewTable: React.FC<
  ImportRevenuePreviewTableProps
> = ({ rows, totalPax, totalRevenue }) => {
  return (
    <div className="border border-slate-200/90 rounded-2xl p-4 bg-white shadow-xs overflow-hidden">
      <div className="pb-3 mb-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChartOutlined className="text-emerald-700 text-sm" />
          <h3 className="text-xs font-bold text-slate-900 mb-0 uppercase tracking-tight">
            Bảng 1: Chi tiết doanh thu tour
          </h3>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold font-mono text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
            Tổng doanh thu: {formatVND(totalRevenue)} đ
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50/90 text-slate-700 font-bold text-[11px] uppercase tracking-wider border-b border-slate-200">
              <th className="py-2.5 px-2.5 text-center w-12 font-bold">STT</th>
              <th className="py-2.5 px-3 text-left min-w-[180px] font-bold">
                Hạng mục
              </th>
              <th className="py-2.5 px-3 text-left min-w-[200px] font-bold">
                Diễn giải
              </th>
              <th className="py-2.5 px-2 text-center w-16 font-bold">ĐVT</th>
              <th className="py-2.5 px-2 text-center w-16 font-bold">SL</th>
              <th className="py-2.5 px-3 text-right w-32 font-bold">Đơn giá</th>
              <th className="py-2.5 px-3 text-right w-36 font-bold">
                Thành tiền
              </th>
              <th className="py-2.5 px-3 text-left w-48 font-bold">
                Trạng thái
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-800">
            {rows.map((row) => {
              const isWarning = row.status === "WARNING";
              const isError = row.status === "ERROR";

              return (
                <tr
                  key={row.id}
                  className={`transition-colors ${
                    isError
                      ? "bg-rose-50/70 hover:bg-rose-100/70 border-l-4 border-l-rose-500"
                      : isWarning
                        ? "bg-amber-50/70 hover:bg-amber-100/70 border-l-4 border-l-amber-500"
                        : "hover:bg-slate-50/70"
                  }`}
                >
                  <td className="py-2.5 px-2.5 text-center font-mono text-slate-500 text-[11px]">
                    {row.stt}
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-slate-800 text-xs">
                    {row.category}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 text-xs">
                    {row.description}
                  </td>
                  <td className="py-2.5 px-2 text-center text-slate-600 text-xs">
                    {row.unit}
                  </td>
                  <td className="py-2.5 px-2 text-center tabular-nums font-mono font-semibold text-slate-800 text-xs">
                    {row.quantity}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums font-mono text-slate-700 text-xs">
                    {formatVND(row.unitPrice)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums font-mono font-bold text-slate-900 text-xs">
                    {formatVND(row.grossAmount)}
                  </td>
                  <td className="py-2.5 px-3">
                    {isWarning ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-300">
                        <WarningOutlined className="text-amber-600 text-xs" />
                        {row.statusMessage || "Cảnh báo"}
                      </span>
                    ) : isError ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800 border border-rose-300">
                        <CloseCircleOutlined className="text-rose-600 text-xs" />
                        {row.statusMessage || "Lỗi dữ liệu"}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--color-primary-soft)] text-[var(--color-primary-700)] border border-emerald-200/60">
                        <CheckCircleOutlined className="text-emerald-500 text-[10px]" />
                        Hợp lệ
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-emerald-50/60 font-bold border-t-2 border-emerald-200 text-slate-900">
              <td
                colSpan={4}
                className="py-2.5 px-3 uppercase text-xs text-emerald-900"
              >
                TỔNG CỘNG DOANH THU
              </td>
              <td className="py-2.5 px-2 text-center font-mono font-extrabold text-xs text-emerald-900">
                {totalPax}
              </td>
              <td className="py-2.5 px-3" />
              <td className="py-2.5 px-3 text-right font-mono font-extrabold text-xs text-emerald-900">
                {formatVND(totalRevenue)} đ
              </td>
              <td className="py-2.5 px-3" />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
