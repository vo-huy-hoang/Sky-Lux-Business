"use client";

import React from "react";
import { Card } from "antd";
import {
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  InfoCircleOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { ImportSession, PaginatedImportErrorsResponse, PaginatedImportRowsResponse } from "@/types/import";
import { UPLOAD_POLICY_CONFIG } from "@/lib/upload-policy";
import { themeTokens } from "@/lib/theme/tokens.config";
import { useImportValidation } from "../hooks/useImportValidation";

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
  const isConfirmed = session?.status === "CONFIRMED";
  const {
    validCount,
    errorCount,
    warningCount,
    totalCount,
    headerWarnings,
  } = useImportValidation(previewData, session);
  const importErrorRowCount = session?.errorRows ?? 0;
  const {
    duplicateWarningCount,
    missingScheduleWarnings,
    contactConflictWarnings,
    lookupWarnings,
    missingCustomerInfo,
    hasMissingCustomerWarning,
    missingCustomerDescription,
  } = headerWarnings;
  const missingScheduleWarningCount = missingScheduleWarnings.length;

  const supplierLookupWarnings = lookupWarnings.filter(
    (item) => item.warning?.type === "SUPPLIER_LOOKUP_UNAVAILABLE",
  );
  const duplicateCheckWarnings = lookupWarnings.filter(
    (item) => item.warning?.type === "DUPLICATE_CHECK_UNAVAILABLE",
  );

  const sidebarWarningCards: Array<{
    key: string;
    title: string;
    message: string;
  }> = [];

  if (hasMissingCustomerWarning) {
    const missingContactTitle = missingCustomerInfo.missingName
      ? "Thiếu thông tin khách hàng (Tên KH)"
      : "Thiếu thông tin liên hệ khách hàng";
    const confirmedDetail =
      missingCustomerInfo.labels.length > 0
        ? `Chưa có: ${missingCustomerInfo.labels.join(", ")}. Bạn có thể cập nhật trực tiếp trong hồ sơ khách hàng.`
        : "Hồ sơ khách hàng lúc nhập thiếu thông tin liên hệ. Bạn có thể cập nhật trực tiếp trong hồ sơ khách hàng.";
    sidebarWarningCards.push({
      key: "MISSING_CUSTOMER_CONTACT",
      title: missingContactTitle,
      message: isConfirmed ? confirmedDetail : missingCustomerDescription,
    });
  }

  if (contactConflictWarnings.length > 0) {
    sidebarWarningCards.push({
      key: "CUSTOMER_IDENTITY_CONFLICT",
      title: `Xung đột định danh khách hàng (${contactConflictWarnings.length})`,
      message:
        contactConflictWarnings[0]?.warning?.message ||
        "Số điện thoại hoặc email trùng với khách hàng khác trong hệ thống.",
    });
  }

  if (missingScheduleWarningCount > 0) {
    sidebarWarningCards.push({
      key: "MISSING_SCHEDULE_DATE",
      title: isConfirmed
        ? `Thiếu ngày lịch trình lúc nhập (${missingScheduleWarningCount} hồ sơ)`
        : `Chưa có ngày lịch trình (${missingScheduleWarningCount} hồ sơ)`,
      message: isConfirmed
        ? "Thông tin đã được lưu; bạn có thể bổ sung Ngày bắt đầu / Ngày kết thúc trực tiếp trong chi tiết hồ sơ."
        : 'Bạn vẫn có thể xác nhận import, hoặc bấm "Chỉnh sửa thông tin" để nhập Ngày bắt đầu / Ngày kết thúc ngay.',
    });
  }

  if (duplicateWarningCount > 0) {
    sidebarWarningCards.push({
      key: "DUPLICATE_ACTIVE_DOSSIER",
      title: isConfirmed
        ? `Cảnh báo trùng lặp lúc kiểm tra: ${duplicateWarningCount} hồ sơ`
        : `Cảnh báo trùng lặp: ${duplicateWarningCount} hồ sơ`,
      message: isConfirmed
        ? "Ghi nhận trùng thông tin tại thời điểm kiểm tra trước khi xác nhận nhập."
        : "Phát hiện thông tin trùng với hồ sơ đang chạy. Vui lòng kiểm tra kỹ trước khi xác nhận nhập.",
    });
  }

  if (supplierLookupWarnings.length > 0) {
    sidebarWarningCards.push({
      key: "SUPPLIER_LOOKUP_UNAVAILABLE",
      title: `Chưa đối soát được nhà cung cấp (${supplierLookupWarnings.length} hồ sơ)`,
      message:
        supplierLookupWarnings[0]?.warning?.message ||
        "Không thể đối soát danh sách nhà cung cấp hiện có do lỗi truy vấn tạm thời. Hệ thống sẽ đối chiếu lại khi xác nhận import.",
    });
  }

  if (duplicateCheckWarnings.length > 0) {
    sidebarWarningCards.push({
      key: "DUPLICATE_CHECK_UNAVAILABLE",
      title: `Chưa kiểm tra được trùng lặp hồ sơ (${duplicateCheckWarnings.length} hồ sơ)`,
      message:
        duplicateCheckWarnings[0]?.warning?.message ||
        "Không thể kiểm tra trùng lặp với hồ sơ đang hoạt động do lỗi truy vấn tạm thời. Vui lòng kiểm tra thủ công trước khi xác nhận.",
    });
  }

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
          <InfoCircleOutlined className="text-emerald-600 text-sm shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-emerald-950">
              {isConfirmed
                ? "Đã hoàn tất nhập các dòng hợp lệ vào hệ thống."
                : "Chỉ những dòng hợp lệ mới được import."}
            </div>
            <div className="text-emerald-800/80 text-[11px] mt-0.5">
              {isConfirmed
                ? "Bạn có thể mở chi tiết hồ sơ hoặc tải lên tệp Excel mới."
                : "Các dòng lỗi sẽ được hiển thị để bạn kiểm tra."}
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
                <CheckCircleOutlined />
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
                <ExclamationCircleOutlined />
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
                <WarningOutlined />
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

          {sidebarWarningCards.map((item) => (
            <div
              key={item.key}
              role="alert"
              className="p-3 rounded-lg border-l-2 border-[var(--color-warning)] bg-[var(--color-warning-soft)] text-xs text-[var(--color-text)] space-y-1"
            >
              <div className="font-bold flex items-center gap-1.5 text-[var(--color-text)]">
                <WarningOutlined
                  aria-hidden="true"
                  className="text-[var(--color-warning-strong)] text-[14px] shrink-0"
                />
                <span>{item.title}</span>
              </div>
              <div className="text-[11px] text-[var(--color-text-muted)] leading-relaxed">
                {item.message}
              </div>
            </div>
          ))}

          {importErrorRowCount > 0 && (
            <div className="p-3 rounded-lg border-l-2 border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-xs text-[var(--color-danger)]">
              <div className="font-bold">
                Lỗi hồ sơ: {importErrorRowCount}
              </div>
              <div className="mt-1 text-[11px] text-[var(--color-text-muted)]">
                Đây là lỗi ở hồ sơ import, không nằm trong các dòng chi tiết ở
                trên.
              </div>
            </div>
          )}

          {/* Lỗi từ hệ thống (Dossier-level errors) */}
          {errorsData?.data && errorsData.data.length > 0 && (
            <div className="pt-3 border-t border-[var(--color-divider)]">
              <div className="text-[11px] font-bold text-[var(--color-danger)] uppercase tracking-wider mb-2">
                Chi tiết lỗi hồ sơ:
              </div>
              <div className="space-y-2">
                {errorsData.data.map((err, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg border-l-2 border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-xs text-[var(--color-danger)] font-medium flex gap-2 items-start"
                  >
                    <ExclamationCircleOutlined className="text-[var(--color-danger)] mt-0.5 shrink-0" />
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
