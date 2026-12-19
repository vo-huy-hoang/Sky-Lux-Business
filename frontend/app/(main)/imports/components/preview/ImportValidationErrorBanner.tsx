"use client";

import React from "react";

export type PreviewStatusFilter = "ALL" | "ERROR" | "WARNING" | "VALID";

export interface ImportValidationErrorBannerProps {
  totalCount: number;
  validCount: number;
  warningCount: number;
  errorCount: number;
  importErrorRowCount: number;
  headerIssueGroupCount?: number;
  statusFilter: PreviewStatusFilter;
  onStatusFilterChange: (nextFilter: PreviewStatusFilter) => void;
}

export const ImportValidationErrorBanner: React.FC<
  ImportValidationErrorBannerProps
> = ({
  totalCount,
  validCount,
  warningCount,
  errorCount,
  importErrorRowCount,
  headerIssueGroupCount = 0,
  statusFilter,
  onStatusFilterChange,
}) => {
  return (
    <div className="p-3.5 rounded-xl bg-gradient-to-r from-rose-50/90 via-amber-50/70 to-emerald-50/40 border border-rose-200 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-rose-500 text-white flex items-center justify-center font-extrabold text-base shadow-xs shrink-0">
          !
        </div>
        <div>
          <div className="text-xs font-bold text-slate-800">
            Phát hiện{" "}
            <span className="text-rose-600 font-extrabold bg-rose-100/90 px-1.5 py-0.5 rounded">
              {errorCount} dòng lỗi
            </span>{" "}
            và{" "}
            <span className="text-amber-700 font-extrabold bg-amber-100/90 px-1.5 py-0.5 rounded">
              {warningCount} cảnh báo
            </span>{" "}
            trong dữ liệu dự toán
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Các dòng chi tiết đã được tô màu hồng viền đỏ và vàng viền cam để
            bạn dễ kiểm tra.
          </div>
          {importErrorRowCount > 0 && (
            <div className="text-[11px] text-[var(--color-danger)] mt-1 font-medium">
              Hồ sơ có {importErrorRowCount} lỗi thông tin chung cần xử lý trước khi xác nhận.
            </div>
          )}
          {headerIssueGroupCount > 0 && (
            <div className="text-[11px] text-[var(--color-warning-strong)] mt-0.5 font-medium">
              Hồ sơ có {headerIssueGroupCount} nhóm cảnh báo thông tin chung (khách hàng / lịch trình / trùng lặp) ở Thẻ 1.
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 text-xs">
        <span className="text-[11px] text-slate-500 mr-1 font-medium hidden sm:inline">
          Lọc xem:
        </span>
        <button
          type="button"
          onClick={() => onStatusFilterChange("ALL")}
          className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer border ${
            statusFilter === "ALL"
              ? "bg-slate-800 text-white border-slate-800"
              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
          }`}
        >
          Tất cả ({totalCount})
        </button>
        <button
          type="button"
          onClick={() => onStatusFilterChange("ERROR")}
          className={`px-2.5 py-1 rounded-md font-bold transition-colors cursor-pointer border ${
            statusFilter === "ERROR"
              ? "bg-rose-600 text-white border-rose-600"
              : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
          }`}
        >
          Dòng lỗi ({errorCount})
        </button>
        <button
          type="button"
          onClick={() => onStatusFilterChange("WARNING")}
          className={`px-2.5 py-1 rounded-md font-bold transition-colors cursor-pointer border ${
            statusFilter === "WARNING"
              ? "bg-amber-500 text-white border-amber-500"
              : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
          }`}
        >
          Cảnh báo ({warningCount})
        </button>
        <button
          type="button"
          onClick={() => onStatusFilterChange("VALID")}
          className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer border ${
            statusFilter === "VALID"
              ? "bg-emerald-700 text-white border-emerald-700"
              : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
          }`}
        >
          Hợp lệ ({validCount})
        </button>
      </div>
    </div>
  );
};
