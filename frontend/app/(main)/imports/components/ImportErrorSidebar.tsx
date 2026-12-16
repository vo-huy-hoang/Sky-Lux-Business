"use client";

import React from "react";
import { Card } from "antd";
import {
  CheckCircleFilled,
  CheckCircleOutlined,
  ExclamationCircleFilled,
  InfoCircleFilled,
  WarningFilled,
} from "@ant-design/icons";
import { ImportSession, PaginatedImportErrorsResponse, PaginatedImportRowsResponse } from "@/types/import";
import { UPLOAD_POLICY_CONFIG } from "@/lib/upload-policy";
import { themeTokens } from "@/lib/theme/tokens.config";
import {
  collectImportRowWarnings,
  collectLookupWarnings,
  getDuplicateWarningCount,
  useImportValidation,
} from "../hooks/useImportValidation";

export interface ImportErrorSidebarProps {
  session?: ImportSession;
  previewData?: PaginatedImportRowsResponse;
  errorsData?: PaginatedImportErrorsResponse;
}

const CHECKLIST_ITEMS = [
  `File hỗ trợ .xlsx, .xls, .csv (tối đa ${UPLOAD_POLICY_CONFIG.import.maxFileSizeMb}MB)`,
  "Đúng cấu trúc theo mẫu (không thêm/xóa cột)",
  "Dòng tiêu đề ở dòng đầu tiên",
  "SL, Đơn giá, VAT phải là số",
  "Đơn giá, Thành tiền phải là số dương",
  "VAT nhập theo % (ví dụ: 10 cho 10%)",
  "Không để trống Hạng mục và Đơn vị",
];

export function ImportErrorSidebar({ session, previewData, errorsData }: ImportErrorSidebarProps) {
  const { validCount, errorCount, warningCount, totalCount } = useImportValidation(previewData);
  const importErrorRowCount = session?.errorRows ?? 0;
  const missingScheduleWarningCount = collectImportRowWarnings(
    previewData?.data,
    "MISSING_SCHEDULE_DATE",
  ).length;

  const duplicateWarningCount = getDuplicateWarningCount(
    session,
    previewData?.data,
  );

  const lookupWarnings = collectLookupWarnings(previewData?.data);
  const supplierLookupWarnings = lookupWarnings.filter(
    (item) => item.warning?.type === "SUPPLIER_LOOKUP_UNAVAILABLE",
  );
  const duplicateCheckWarnings = lookupWarnings.filter(
    (item) => item.warning?.type === "DUPLICATE_CHECK_UNAVAILABLE",
  );

  const lookupWarningCards = [
    {
      key: "SUPPLIER_LOOKUP_UNAVAILABLE",
      count: supplierLookupWarnings.length,
      title: `Chưa đối soát được nhà cung cấp (${supplierLookupWarnings.length} hồ sơ)`,
      message:
        supplierLookupWarnings[0]?.warning?.message ||
        "Không thể đối soát danh sách nhà cung cấp hiện có do lỗi truy vấn tạm thời. Hệ thống sẽ đối chiếu lại khi xác nhận import.",
    },
    {
      key: "DUPLICATE_CHECK_UNAVAILABLE",
      count: duplicateCheckWarnings.length,
      title: `Chưa kiểm tra được trùng lặp hồ sơ (${duplicateCheckWarnings.length} hồ sơ)`,
      message:
        duplicateCheckWarnings[0]?.warning?.message ||
        "Không thể kiểm tra trùng lặp với hồ sơ đang hoạt động do lỗi truy vấn tạm thời. Vui lòng kiểm tra thủ công trước khi xác nhận.",
    },
  ].filter((item) => item.count > 0);

  return (
    <div className="space-y-4">
      {/* 1. Lưu ý kiểm tra dữ liệu */}
      <Card
        className="skylux-card shadow-xs rounded-xl overflow-hidden border border-[var(--color-border)]"
        styles={{
          header: {
            borderBottom: `1px solid ${themeTokens.neutral.divider}`,
            padding: "12px 18px",
            fontSize: "14px",
            fontWeight: 700,
            color: themeTokens.neutral.text,
          },
          body: { padding: "16px 18px" },
        }}
        title="Lưu ý kiểm tra dữ liệu"
      >
        <div className="space-y-2 text-xs text-slate-700">
          {CHECKLIST_ITEMS.map((item, idx) => (
            <div key={idx} className="flex items-start gap-2 leading-snug">
              <CheckCircleOutlined className="text-emerald-600 text-xs shrink-0 mt-0.5" />
              <span>{item}</span>
            </div>
          ))}
        </div>

        <div className="mt-4 p-3 rounded-xl bg-emerald-50/70 border border-emerald-100/90 text-xs text-emerald-900 flex items-start gap-2.5 leading-relaxed">
          <InfoCircleFilled className="text-emerald-600 text-sm shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-emerald-950">
              Chỉ những dòng hợp lệ mới được import.
            </div>
            <div className="text-emerald-800/80 text-[11px] mt-0.5">
              Các dòng lỗi sẽ được hiển thị để bạn kiểm tra.
            </div>
          </div>
        </div>
      </Card>

      {/* 2. Phần 5: Kết quả kiểm tra */}
      <Card
        className="skylux-card shadow-xs rounded-xl overflow-hidden border border-[var(--color-border)]"
        styles={{
          header: {
            borderBottom: `1px solid ${themeTokens.neutral.divider}`,
            padding: "12px 18px",
            fontSize: "14px",
            fontWeight: 700,
            color: themeTokens.neutral.text,
          },
          body: { padding: "16px 18px" },
        }}
        title="5. Kết quả kiểm tra"
      >
        <div className="space-y-3">
          {/* Dòng hợp lệ */}
          <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-100/80 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-emerald-500 flex items-center justify-center text-white text-base shadow-xs">
                <CheckCircleFilled />
              </div>
              <div className="text-xs font-semibold text-slate-700">
                Dòng chi tiết hợp lệ
              </div>
            </div>
            <div className="text-2xl font-bold font-mono text-emerald-800">
              {validCount}
            </div>
          </div>

          {/* Dòng lỗi */}
          <div className="p-3.5 rounded-xl bg-rose-50/60 border border-rose-100/80 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-rose-500 flex items-center justify-center text-white text-base shadow-xs">
                <ExclamationCircleFilled />
              </div>
              <div className="text-xs font-semibold text-slate-700">
                Dòng chi tiết lỗi
              </div>
            </div>
            <div className="text-2xl font-bold font-mono text-rose-700">
              {errorCount}
            </div>
          </div>

          {/* Cảnh báo */}
          <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-100/80 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-amber-500 flex items-center justify-center text-white text-base shadow-xs">
                <WarningFilled />
              </div>
              <div className="text-xs font-semibold text-slate-700">
                Cảnh báo dòng chi tiết
              </div>
            </div>
            <div className="text-2xl font-bold font-mono text-amber-700">
              {warningCount}
            </div>
          </div>

          <div className="pt-2 text-left text-xs font-medium text-slate-500">
            Tổng dòng chi tiết:{" "}
            <span className="font-semibold text-slate-800 font-mono">
              {totalCount}
            </span>
          </div>

          {missingScheduleWarningCount > 0 && (
            <div className="p-3 rounded-xl bg-[var(--color-warning-soft)] border border-[var(--color-warning)]/40 text-xs text-[var(--color-text)] space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-[var(--color-text)]">
                <WarningFilled className="text-[var(--color-warning)]" />
                <span>Chưa có ngày lịch trình ({missingScheduleWarningCount} hồ sơ)</span>
              </div>
              <div className="text-[11px] text-[var(--color-text-muted)] leading-relaxed">
                Bạn vẫn có thể xác nhận import, hoặc bấm &ldquo;Chỉnh sửa thông tin&rdquo; để nhập Ngày bắt đầu / Ngày kết thúc ngay.
              </div>
            </div>
          )}

          {duplicateWarningCount > 0 && (
            <div className="p-3 rounded-xl bg-amber-50/90 border border-amber-300 text-xs text-amber-950 space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-amber-900">
                <WarningFilled className="text-amber-600" />
                <span>Cảnh báo trùng lặp: {duplicateWarningCount} hồ sơ</span>
              </div>
              <div className="text-[11px] text-amber-800 leading-relaxed">
                Phát hiện thông tin trùng với hồ sơ đang chạy. Vui lòng kiểm tra kỹ trước khi xác nhận nhập.
              </div>
            </div>
          )}

          {lookupWarningCards.map((item) => (
            <div
              key={item.key}
              role="alert"
              className="p-3 rounded-lg border-l-2 border-[var(--color-warning)] bg-[var(--color-warning-soft)] text-xs text-[var(--color-text)] space-y-1"
            >
              <div className="font-bold flex items-center gap-1.5 text-[var(--color-text)]">
                <WarningFilled
                  aria-hidden="true"
                  className="text-[var(--color-warning)] text-[14px] shrink-0"
                />
                <span>{item.title}</span>
              </div>
              <div className="text-[11px] text-[var(--color-text-muted)] leading-relaxed">
                {item.message}
              </div>
            </div>
          ))}

          {importErrorRowCount > 0 && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
              <div className="font-bold">
                Lỗi hồ sơ: {importErrorRowCount}
              </div>
              <div className="mt-1 text-[11px] text-rose-700/80">
                Đây là lỗi ở hồ sơ import, không nằm trong các dòng chi tiết ở
                trên.
              </div>
            </div>
          )}

          {/* Lỗi từ hệ thống (Dossier-level errors) */}
          {errorsData?.data && errorsData.data.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <div className="text-[11px] font-bold text-rose-800 uppercase tracking-wider mb-2">
                Chi tiết lỗi hồ sơ:
              </div>
              <div className="space-y-2">
                {errorsData.data.map((err, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex gap-2 items-start"
                  >
                    <ExclamationCircleFilled className="text-rose-500 mt-0.5 shrink-0" />
                    <span>{err.errorMessage}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

export default ImportErrorSidebar;
