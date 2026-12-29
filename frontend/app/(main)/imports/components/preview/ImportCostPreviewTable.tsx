"use client";

import React, { useState } from "react";
import { Button, Input, Select, Tag } from "antd";
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  FileExcelOutlined,
  PlusCircleOutlined,
  SaveOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { parseVatRate } from "@/lib/estimate-valuation";
import { useFinancialTaxRates } from "@/lib/stores/financial-tax-store";
import type { ValidatedLine } from "../../hooks/useImportValidation";
import { formatVND } from "./formatters";

export interface ImportCostPreviewTableProps {
  costGroups: Record<string, ValidatedLine[]>;
  totalCost: number;
  errorCount: number;
  vatOverrides: Record<string, number>;
  hasPendingVatChanges: boolean;
  isSavingChanges: boolean;
  onBulkApplyVat: (rate: number) => void;
  onSaveVatChanges: () => void;
  onVatChange: (lineId: string, rate: number) => void;
  onSaveDescription: (lineIdx: number, nextDescription: string) => Promise<boolean>;
  onDeleteCostLine: (lineIdx: number) => Promise<void>;
}

export const ImportCostPreviewTable: React.FC<ImportCostPreviewTableProps> = ({
  costGroups,
  totalCost,
  errorCount,
  vatOverrides,
  hasPendingVatChanges,
  isSavingChanges,
  onBulkApplyVat,
  onSaveVatChanges,
  onVatChange,
  onSaveDescription,
  onDeleteCostLine,
}) => {
  const { costVatPercent } = useFinancialTaxRates();
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [editingDescription, setEditingDescription] = useState<string>("");

  const handleStartEditDescription = (lineId: string, currentText: string) => {
    setEditingLineId(lineId);
    setEditingDescription(currentText);
  };

  const handleConfirmDescription = async (lineIdx: number) => {
    const saved = await onSaveDescription(lineIdx, editingDescription.trim());
    if (saved) {
      setEditingLineId(null);
    }
  };

  return (
    <div className="border border-slate-200/90 rounded-2xl bg-white shadow-xs overflow-hidden">
      <div className="p-4 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileExcelOutlined className="text-emerald-700 text-sm" />
          <h3 className="text-xs font-bold text-slate-900 mb-0 uppercase tracking-tight">
            Bảng 2: Chi tiết dự toán chi phí dịch vụ tour
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full">
            {errorCount} dòng lỗi cần xử lý
          </span>
          <span className="text-xs font-bold font-mono text-slate-800 bg-slate-100 px-3 py-1 rounded-full">
            Tổng chi phí: {formatVND(totalCost)} đ
          </span>
        </div>
      </div>

      {/* Quick Actions Bar for Tax & Bulk Overrides */}
      <div className="px-4 py-2.5 bg-slate-50/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-600">
            Tác vụ nhanh thuế Mục I:
          </span>
          <Button
            size="small"
            type="dashed"
            className="text-xs font-bold border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100"
            onClick={() => onBulkApplyVat(costVatPercent)}
          >
            Áp dụng VAT {costVatPercent}% theo cấu hình
          </Button>
          {costVatPercent !== 10 && (
            <Button
              size="small"
              type="dashed"
              className="text-xs font-medium text-slate-700 border-slate-300 hover:bg-slate-100"
              onClick={() => onBulkApplyVat(10)}
            >
              Áp dụng VAT 10%
            </Button>
          )}
          <Button
            size="small"
            type="dashed"
            className="text-xs font-medium text-slate-700 border-slate-300 hover:bg-slate-100"
            onClick={() => onBulkApplyVat(0)}
          >
            Áp dụng VAT 0%
          </Button>
        </div>

        {hasPendingVatChanges && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-amber-800 bg-amber-100 px-2 py-1 rounded">
              Có mức thuế đã thay đổi chưa lưu
            </span>
            <Button
              type="primary"
              size="small"
              icon={<SaveOutlined />}
              loading={isSavingChanges}
              onClick={onSaveVatChanges}
              className="bg-emerald-700 hover:bg-emerald-800 text-xs font-bold"
            >
              Lưu thay đổi thuế
            </Button>
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50/90 text-slate-700 font-bold text-[11px] uppercase tracking-wider border-b border-slate-200">
              <th className="py-2.5 px-2.5 text-center w-12 font-bold">STT</th>
              <th className="py-2.5 px-3 text-left min-w-[200px] font-bold">
                Nội dung dịch vụ
              </th>
              <th className="py-2.5 px-3 text-left min-w-[220px] font-bold">
                Nhà cung cấp & Trạng thái nhận diện
              </th>
              <th className="py-2.5 px-2 text-center w-14 font-bold">SL</th>
              <th className="py-2.5 px-2 text-center w-24 font-bold">ĐVT</th>
              <th className="py-2.5 px-3 text-right w-28 font-bold">
                Đơn giá (VNĐ)
              </th>
              <th className="py-2.5 px-2 text-center w-28 font-bold">
                VAT (%)
              </th>
              <th className="py-2.5 px-3 text-right w-32 font-bold">
                Thành tiền (VNĐ)
              </th>
              <th className="py-2.5 px-3 text-left min-w-[170px] font-bold">
                Trạng thái
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-800">
            {Object.entries(costGroups).map(([groupTitle, items]) => (
              <React.Fragment key={groupTitle}>
                <tr className="bg-slate-100/90 border-t border-b border-slate-200/80">
                  <td
                    colSpan={9}
                    className="py-2 px-3 font-bold text-slate-800 text-[11px] uppercase"
                  >
                    {groupTitle}
                  </td>
                </tr>

                {items.map((row) => {
                  const isError = row.status === "ERROR";
                  const isWarning = row.status === "WARNING";
                  const isVatOverridden = vatOverrides[row.id] !== undefined;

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
                      <td
                        className={`py-2 px-2.5 text-center font-mono text-[11px] ${
                          isError
                            ? "text-rose-600 font-bold"
                            : "text-slate-500"
                        }`}
                      >
                        {row.stt}
                      </td>

                      <td className="py-2 px-3 font-semibold text-slate-800 text-xs">
                        {editingLineId === row.id ? (
                          <div className="flex items-center gap-1.5 min-w-[200px]">
                            <Input
                              size="small"
                              value={editingDescription}
                              autoFocus
                              placeholder="Nhập tên dịch vụ..."
                              onChange={(e) =>
                                setEditingDescription(e.target.value)
                              }
                              onPressEnter={() =>
                                handleConfirmDescription(Number(row.stt) - 1)
                              }
                              className="text-xs"
                            />
                            <Button
                              size="small"
                              type="primary"
                              className="bg-emerald-700 text-xs px-2"
                              onClick={() =>
                                handleConfirmDescription(Number(row.stt) - 1)
                              }
                            >
                              Lưu
                            </Button>
                            <Button
                              size="small"
                              className="text-xs px-2"
                              onClick={() => setEditingLineId(null)}
                            >
                              Hủy
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-1 group">
                            {row.content ? (
                              <span>{row.content}</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-800 font-bold bg-amber-50 border border-amber-300 px-2 py-0.5 rounded text-[11px]">
                                ⚠️ Thiếu tên dịch vụ
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                handleStartEditDescription(
                                  row.id,
                                  row.content || "",
                                )
                              }
                              className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-emerald-700 p-0.5 transition-opacity cursor-pointer"
                              title="Chỉnh sửa tên dịch vụ"
                            >
                              <EditOutlined className="text-xs" />
                            </button>
                          </div>
                        )}
                      </td>

                      <td className="py-2 px-3 text-slate-600 text-xs">
                        {row.supplier && row.supplier !== "Tự do" ? (
                          row.supplierStatus === "EXISTING" ? (
                            <Tag
                              icon={
                                <CheckCircleOutlined className="text-xs" />
                              }
                              className="font-medium text-xs rounded-md px-2 py-1 border border-[var(--color-success-border)] bg-[var(--color-primary-soft)] text-[var(--color-primary-900)]"
                            >
                              {row.supplier} (NCC có sẵn)
                            </Tag>
                          ) : (
                            <Tag
                              icon={
                                <PlusCircleOutlined className="text-xs" />
                              }
                              className="font-medium text-xs rounded-md px-2 py-1 border border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] text-[var(--color-warning-strong)]"
                            >
                              {row.supplier} (Tạo NCC mới)
                            </Tag>
                          )
                        ) : (
                          <span className="text-slate-400 text-xs">Tự do</span>
                        )}
                      </td>

                      <td className="py-2 px-2 text-center tabular-nums font-mono font-semibold text-slate-800 text-xs">
                        {row.quantity}
                      </td>

                      <td className="py-2 px-2 text-center text-slate-600 text-xs">
                        {row.unitText}
                      </td>

                      <td className="py-2 px-3 text-right tabular-nums font-mono text-xs">
                        {row.unitPriceError ? (
                          <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-bold border border-rose-300 inline-block">
                            {String(row.unitPrice)}
                          </span>
                        ) : (
                          <span className="text-slate-700">
                            {formatVND(row.unitPrice)}
                          </span>
                        )}
                      </td>

                      <td className="py-1.5 px-2 text-center tabular-nums font-mono text-xs">
                        <Select
                          size="small"
                          value={parseVatRate(row.vatRate)}
                          onChange={(val) => onVatChange(row.id, val)}
                          className={`w-20 text-xs tabular-nums font-mono font-semibold ${
                            isVatOverridden
                              ? "border border-amber-400 rounded"
                              : ""
                          }`}
                          options={Array.from(new Set([0, 5, 8, 10, costVatPercent, parseVatRate(row.vatRate)]))
                            .sort((a, b) => a - b)
                            .map((value) => ({ value, label: `${value}%` }))}
                        />
                      </td>

                      <td className="py-2 px-3 text-right tabular-nums font-mono text-xs">
                        {row.totalAmountError ? (
                          <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-bold border border-rose-300 inline-block">
                            {String(row.totalAmount)}
                          </span>
                        ) : (
                          <div>
                            <span className="text-slate-900 font-bold">
                              {formatVND(row.totalAmount)}
                            </span>
                            {row.isTamperedFormula &&
                              row.sourceAmount !== undefined && (
                                <div
                                  className="text-[10px] text-amber-700 tabular-nums font-mono mt-0.5"
                                  title="Excel ghi số khác với SL × HS × Đơn giá"
                                >
                                  Excel: {formatVND(row.sourceAmount)}
                                </div>
                              )}
                          </div>
                        )}
                      </td>

                      <td className="py-2 px-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            {isError ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700 border border-rose-300">
                                <CloseCircleOutlined className="text-rose-600 text-xs shrink-0" />
                                <span className="truncate">
                                  {row.statusMessage}
                                </span>
                              </span>
                            ) : isWarning ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
                                <WarningOutlined className="text-amber-600 text-xs shrink-0" />
                                <span className="truncate">
                                  {row.statusMessage}
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--color-primary-soft)] text-[var(--color-primary-700)] border border-emerald-200/60">
                                <CheckCircleOutlined className="text-emerald-500 text-[10px] shrink-0" />
                                Hợp lệ
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onDeleteCostLine(Number(row.stt) - 1)
                            }
                            className="text-slate-400 hover:text-rose-600 p-1 rounded hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                            title="Xóa dòng này khỏi dự toán"
                          >
                            <DeleteOutlined className="text-xs" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </React.Fragment>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100/90 font-bold border-t-2 border-slate-300 text-slate-900">
              <td colSpan={7} className="py-2.5 px-3 uppercase text-xs">
                TỔNG CỘNG CHI PHÍ TOUR
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-extrabold text-xs text-slate-900">
                {formatVND(totalCost)} đ
              </td>
              <td className="py-2.5 px-3" />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
