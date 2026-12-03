"use client";

import React, { useState } from "react";
import { Tooltip } from "antd";
import {
  CloseCircleOutlined,
  DownOutlined,
  UpOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import type { ValidatedLine } from "../../hooks/useImportValidation";
import { formatVND } from "./formatters";

export interface ImportRawExcelTableProps {
  rows: ValidatedLine[];
  primaryDuplicateWarning?: any;
}

export const ImportRawExcelTable: React.FC<ImportRawExcelTableProps> = ({
  rows,
  primaryDuplicateWarning,
}) => {
  const [isRawExpanded, setIsRawExpanded] = useState(false);

  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
      <div className="p-3 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between">
        <span className="text-xs font-bold text-slate-700">
          Danh sách dòng dữ liệu gốc từ file Excel
        </span>
        <span className="text-xs text-slate-400">
          Hiển thị {isRawExpanded ? rows.length : 10} / {rows.length} dòng
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[var(--color-surface-muted)] text-slate-700 font-semibold border-b border-[var(--color-border)]">
              <th className="py-2.5 px-3 text-center w-12 text-slate-500 font-medium">
                STT
              </th>
              <th className="py-2.5 px-3.5 min-w-[190px]">Hạng mục</th>
              <th className="py-2.5 px-3 text-center w-14">SL</th>
              <th className="py-2.5 px-3 min-w-[70px]">Đơn vị</th>
              <th className="py-2.5 px-3.5 text-right min-w-[120px]">
                Đơn giá (VND)
              </th>
              <th className="py-2.5 px-3 text-center min-w-[75px]">VAT (%)</th>
              <th className="py-2.5 px-3.5 text-right min-w-[130px]">
                Thành tiền (VND)
              </th>
              <th className="py-2.5 px-3.5 min-w-[160px]">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(isRawExpanded ? rows : rows.slice(0, 10)).map((row) => {
              const isError = row.status === "ERROR";
              return (
                <tr
                  key={row.id}
                  className={`transition-colors ${
                    isError
                      ? "bg-rose-50/70 hover:bg-rose-100/70 border-l-4 border-l-rose-500"
                      : "bg-white hover:bg-slate-50/70"
                  }`}
                >
                  <td
                    className={`py-2.5 px-3 text-center font-medium ${
                      isError ? "text-rose-600 font-bold" : "text-slate-500"
                    }`}
                  >
                    {row.stt}
                  </td>
                  <td className="py-2.5 px-3.5 text-slate-800 font-normal">
                    {row.content}
                  </td>
                  <td className="py-2.5 px-3 text-center text-slate-700 font-mono">
                    {row.quantity}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{row.unitText}</td>
                  <td className="py-2.5 px-3.5 text-right font-mono">
                    {row.unitPriceError ? (
                      <span className="text-rose-600 font-bold bg-rose-100 px-1.5 py-0.5 rounded border border-rose-300">
                        {String(row.unitPrice)}
                      </span>
                    ) : (
                      <span className="text-slate-800">
                        {formatVND(row.unitPrice)}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono">
                    {row.vatRateError ? (
                      <span className="text-rose-600 font-bold bg-rose-100 px-1.5 py-0.5 rounded border border-rose-300">
                        {String(row.vatRate)}
                      </span>
                    ) : (
                      <span className="text-slate-800">
                        {String(row.vatRate)}%
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3.5 text-right font-mono">
                    {row.totalAmountError ? (
                      <span className="text-rose-600 font-bold bg-rose-100 px-1.5 py-0.5 rounded border border-rose-300">
                        {String(row.totalAmount)}
                      </span>
                    ) : (
                      <span className="text-slate-800 font-medium">
                        {formatVND(row.totalAmount)}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3.5">
                    {isError ? (
                      <span className="inline-flex items-center gap-1.5 text-rose-600 font-bold text-xs bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                        <CloseCircleOutlined className="text-rose-500 text-xs" />
                        {row.statusMessage}
                      </span>
                    ) : primaryDuplicateWarning ? (
                      <Tooltip
                        title={
                          primaryDuplicateWarning.message ||
                          `Hồ sơ "${primaryDuplicateWarning.existingDossierCode || ""}" đang hoạt động trong hệ thống.`
                        }
                      >
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-300">
                          <WarningOutlined className="text-amber-600 text-xs" />
                          ⚠️ Trùng hồ sơ hiện có
                        </span>
                      </Tooltip>
                    ) : (
                      <span className="inline-block px-3 py-0.5 rounded-full text-[11px] font-medium bg-[var(--color-primary-soft)] text-[var(--color-primary-700)] border border-emerald-200/60">
                        Hợp lệ
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="px-3.5 py-2.5 border-t border-slate-100 bg-[var(--color-surface-muted)]">
        <button
          type="button"
          onClick={() => setIsRawExpanded(!isRawExpanded)}
          className="text-xs font-semibold text-emerald-800 hover:text-emerald-900 transition-colors inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0"
        >
          <span>
            {isRawExpanded
              ? "Thu gọn về 10 dòng đầu"
              : `Xem tất cả ${rows.length} dòng`}
          </span>
          {isRawExpanded ? (
            <UpOutlined className="text-[10px]" />
          ) : (
            <DownOutlined className="text-[10px]" />
          )}
        </button>
      </div>
    </div>
  );
};
