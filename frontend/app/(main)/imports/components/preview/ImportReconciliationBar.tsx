"use client";

import React from "react";
import { Radio, Tag } from "antd";
import {
  CheckCircleOutlined,
  SafetyCertificateOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import type { FinancialReconciliation } from "@/types/import";
import { formatVND } from "./formatters";

export type ReconciliationChoice =
  | "USE_CALCULATED_ITEMS"
  | "PRESERVE_EXCEL_SUMMARY";

export interface ImportSourceSummary {
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  profitRate: number;
}

export interface ImportReconciliationBarProps {
  sourceSummary: ImportSourceSummary;
  reconciliation: FinancialReconciliation;
  reconciliationChoice: ReconciliationChoice;
  onReconciliationChoiceChange: (choice: ReconciliationChoice) => void;
}

export const ImportReconciliationBar: React.FC<
  ImportReconciliationBarProps
> = ({
  sourceSummary,
  reconciliation,
  reconciliationChoice,
  onReconciliationChoiceChange,
}) => {
  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <SafetyCertificateOutlined className="text-emerald-700 text-base" />
          <h3 className="text-sm font-bold text-slate-900 mb-0 uppercase tracking-tight">
            Thẻ 3: Đối soát tài chính & Sức khỏe dự toán
          </h3>
        </div>
        <div>
          {reconciliation.status === "MATCHED" && (
            <Tag
              icon={<CheckCircleOutlined className="text-emerald-600" />}
              className="font-bold text-xs px-3 py-1 rounded-full m-0 border border-emerald-300 bg-[var(--color-primary-soft)] text-[var(--color-primary-900)]"
            >
              Khớp dữ liệu hoàn hảo (Delta &le; 1 đ)
            </Tag>
          )}
          {reconciliation.status === "ROUNDING_TOLERANCE" && (
            <Tag
              icon={<CheckCircleOutlined className="text-blue-600" />}
              className="font-bold text-xs px-3 py-1 rounded-full m-0 border border-blue-200 bg-blue-50 text-blue-900"
            >
              Chênh lệch làm tròn cho phép (&le; 1.000 đ)
            </Tag>
          )}
          {reconciliation.status === "MISMATCH" && (
            <Tag
              icon={<WarningOutlined className="text-rose-600" />}
              className="font-bold text-xs px-3 py-1 rounded-full m-0 border border-rose-300 bg-rose-50 text-rose-900"
            >
              Phát hiện chênh lệch tài chính (&gt; 1.000 đ)
            </Tag>
          )}
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50/90 text-slate-700 font-bold text-[11px] uppercase tracking-wider border-b border-slate-200">
              <th className="py-2.5 px-3 text-left min-w-[160px]">
                Chỉ tiêu tài chính
              </th>
              <th className="py-2.5 px-3 text-right min-w-[160px]">
                Con số trong file Excel (Source)
              </th>
              <th className="py-2.5 px-3 text-right min-w-[160px]">
                CRM tính toán độc lập
              </th>
              <th className="py-2.5 px-3 text-right min-w-[140px]">
                Chênh lệch (Delta)
              </th>
              <th className="py-2.5 px-3 text-center w-36">
                Đánh giá đối soát
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-800">
            <tr className="hover:bg-slate-50/70">
              <td className="py-2.5 px-3 font-semibold text-slate-800">
                Tổng Doanh thu (Gross)
              </td>
              <td className="py-2.5 px-3 text-right tabular-nums font-mono font-medium">
                {formatVND(sourceSummary.totalRevenue)} đ
              </td>
              <td className="py-2.5 px-3 text-right tabular-nums font-mono font-bold text-emerald-800">
                {formatVND(reconciliation.calculatedRevenue)} đ
              </td>
              <td className="py-2.5 px-3 text-right tabular-nums font-mono font-bold">
                <span
                  className={
                    reconciliation.revenueDelta > 1000
                      ? "text-rose-600 bg-rose-50 px-2 py-0.5 rounded"
                      : "text-emerald-700"
                  }
                >
                  {formatVND(reconciliation.revenueDelta)} đ
                </span>
              </td>
              <td className="py-2.5 px-3 text-center">
                {reconciliation.revenueDelta <= 1000 ? (
                  <Tag className="font-semibold text-xs m-0 border border-emerald-300 bg-[var(--color-primary-soft)] text-[var(--color-primary-900)]">
                    Khớp
                  </Tag>
                ) : (
                  <Tag className="font-bold text-xs m-0 border border-rose-300 bg-rose-50 text-rose-800">
                    Lệch &gt; 1k
                  </Tag>
                )}
              </td>
            </tr>

            <tr className="hover:bg-slate-50/70">
              <td className="py-2.5 px-3 font-semibold text-slate-800">
                Tổng Chi phí dịch vụ
              </td>
              <td className="py-2.5 px-3 text-right tabular-nums font-mono font-medium">
                {formatVND(sourceSummary.totalCost)} đ
              </td>
              <td className="py-2.5 px-3 text-right tabular-nums font-mono font-bold text-slate-800">
                {formatVND(reconciliation.calculatedCost)} đ
              </td>
              <td className="py-2.5 px-3 text-right tabular-nums font-mono font-bold">
                <span
                  className={
                    reconciliation.costDelta > 1000
                      ? "text-rose-600 bg-rose-50 px-2 py-0.5 rounded"
                      : "text-emerald-700"
                  }
                >
                  {formatVND(reconciliation.costDelta)} đ
                </span>
              </td>
              <td className="py-2.5 px-3 text-center">
                {reconciliation.costDelta <= 1000 ? (
                  <Tag className="font-semibold text-xs m-0 border border-emerald-300 bg-[var(--color-primary-soft)] text-[var(--color-primary-900)]">
                    Khớp
                  </Tag>
                ) : (
                  <Tag className="font-bold text-xs m-0 border border-rose-300 bg-rose-50 text-rose-800">
                    Lệch &gt; 1k
                  </Tag>
                )}
              </td>
            </tr>

            <tr className="hover:bg-slate-50/70">
              <td className="py-2.5 px-3 font-semibold text-slate-800">
                Lợi nhuận gộp
              </td>
              <td className="py-2.5 px-3 text-right tabular-nums font-mono font-medium">
                {formatVND(sourceSummary.totalProfit)} đ
              </td>
              <td className="py-2.5 px-3 text-right tabular-nums font-mono font-bold text-emerald-700">
                {formatVND(reconciliation.calculatedGrossProfit)} đ
              </td>
              <td className="py-2.5 px-3 text-right tabular-nums font-mono font-bold">
                <span
                  className={
                    reconciliation.profitDelta > 1000
                      ? "text-rose-600 bg-rose-50 px-2 py-0.5 rounded"
                      : "text-emerald-700"
                  }
                >
                  {formatVND(reconciliation.profitDelta)} đ
                </span>
              </td>
              <td className="py-2.5 px-3 text-center">
                {reconciliation.profitDelta <= 1000 ? (
                  <Tag className="font-semibold text-xs m-0 border border-emerald-300 bg-[var(--color-primary-soft)] text-[var(--color-primary-900)]">
                    Khớp
                  </Tag>
                ) : (
                  <Tag className="font-bold text-xs m-0 border border-rose-300 bg-rose-50 text-rose-800">
                    Lệch &gt; 1k
                  </Tag>
                )}
              </td>
            </tr>

            <tr className="hover:bg-slate-50/70 bg-emerald-50/30 font-semibold">
              <td className="py-2.5 px-3 text-slate-900">
                Tỷ suất lợi nhuận (%)
              </td>
              <td className="py-2.5 px-3 text-right tabular-nums font-mono">
                {sourceSummary.profitRate
                  ? `${(sourceSummary.profitRate * 100).toFixed(1)}%`
                  : "-"}
              </td>
              <td className="py-2.5 px-3 text-right tabular-nums font-mono text-emerald-800 font-bold">
                {reconciliation.calculatedProfitMarginPercent.toFixed(1)}%
              </td>
              <td className="py-2.5 px-3 text-right tabular-nums font-mono text-slate-400">
                -
              </td>
              <td className="py-2.5 px-3 text-center">
                <Tag className="font-semibold text-xs m-0 border border-slate-300 bg-[var(--color-surface-muted)] text-slate-700">
                  Tự động
                </Tag>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {reconciliation.status === "MISMATCH" && (
        <div className="p-4 rounded-xl bg-amber-50/90 border border-amber-300 space-y-3">
          <div className="flex items-start gap-2.5">
            <WarningOutlined className="text-amber-600 text-lg mt-0.5 shrink-0" />
            <div className="space-y-1">
              <h4 className="text-xs font-bold text-amber-950 mb-0">
                CẢNH BÁO: Phát hiện chênh lệch tài chính giữa file Excel và CRM
                (&gt; 1.000 đ)
              </h4>
              <p className="text-[11px] text-amber-900 mb-0">
                Tổng cộng tính theo từng dòng dịch vụ thực tế khác với con số
                tóm tắt ghi trong ô Excel. Vui lòng chọn phương án ghi nhận
                trước khi bấm Xác nhận nhập:
              </p>
              {reconciliation.warnings?.length > 0 && (
                <ul className="text-[11px] text-amber-800 pl-4 list-disc space-y-0.5 mt-1">
                  {reconciliation.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-amber-200">
            <Radio.Group
              value={reconciliationChoice}
              onChange={(e) => onReconciliationChoiceChange(e.target.value)}
              className="flex flex-col gap-2"
            >
              <Radio
                value="USE_CALCULATED_ITEMS"
                className="text-xs font-semibold text-slate-800"
              >
                <span>
                  <strong>Lấy theo tổng từng dòng thực tế (Khuyến nghị)</strong>{" "}
                  &mdash; CRM sẽ lưu số liệu chuẩn xác tính từ từng dịch vụ cấu
                  thành tour.
                </span>
              </Radio>
              <Radio
                value="PRESERVE_EXCEL_SUMMARY"
                className="text-xs font-semibold text-slate-800"
              >
                <span>
                  <strong>Giữ nguyên con số tổng trong file Excel</strong>{" "}
                  &mdash; CRM ghi nhận số tổng từ ô tóm tắt của file Excel và
                  lưu chênh lệch vào hồ sơ đối soát.
                </span>
              </Radio>
            </Radio.Group>
          </div>
        </div>
      )}
    </div>
  );
};
