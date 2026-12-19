"use client";

import React from "react";
import { Alert, Button, Tag, Tooltip } from "antd";
import {
  CheckCircleOutlined,
  EditOutlined,
  PlusCircleOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { ImportRow } from "@/types/import";
import { formatScheduleDateDisplay } from "@/lib/schedule-date-utils";
import {
  analyzeImportHeaderWarnings,
  type BudgetMetadata,
  type ImportHeaderWarningsSummary,
  type ImportRowWarningEntry,
} from "../../hooks/useImportValidation";

export type { ImportRowWarningEntry };

export interface ImportMetadataSummaryCardProps {
  metadata: BudgetMetadata;
  totalPax: number;
  costCount: number;
  rawRow?: ImportRow;
  allRows?: ImportRow[];
  isCustomerBudget?: boolean;
  headerWarnings?: ImportHeaderWarningsSummary;
  duplicateWarningCount?: number;
  duplicateWarnings?: ImportRowWarningEntry[];
  missingScheduleWarnings?: ImportRowWarningEntry[];
  contactConflictWarnings?: ImportRowWarningEntry[];
  missingContactWarnings?: ImportRowWarningEntry[];
  primaryDuplicateWarning?: any;
  onEditMetadata?: (row: ImportRow) => void;
}

export const ImportMetadataSummaryCard: React.FC<
  ImportMetadataSummaryCardProps
> = ({
  metadata,
  totalPax,
  costCount,
  rawRow,
  allRows,
  isCustomerBudget,
  headerWarnings,
  duplicateWarningCount: duplicateWarningCountProp = 0,
  duplicateWarnings: duplicateWarningsProp = [],
  missingScheduleWarnings: missingScheduleWarningsProp = [],
  contactConflictWarnings: contactConflictWarningsProp = [],
  missingContactWarnings: missingContactWarningsProp = [],
  primaryDuplicateWarning: primaryDuplicateWarningProp,
  onEditMetadata,
}) => {
  const resolvedSummary =
    headerWarnings ??
    analyzeImportHeaderWarnings({
      rows: allRows ?? (rawRow ? [rawRow] : undefined),
      rawRow,
      isCustomerBudget: isCustomerBudget ?? Boolean(rawRow),
      metadata,
    });

  const duplicateWarningCount = headerWarnings
    ? resolvedSummary.duplicateWarningCount
    : Math.max(duplicateWarningCountProp, resolvedSummary.duplicateWarningCount);
  const duplicateWarnings =
    headerWarnings || duplicateWarningsProp.length === 0
      ? resolvedSummary.duplicateWarnings
      : duplicateWarningsProp;
  const missingScheduleWarnings =
    headerWarnings || missingScheduleWarningsProp.length === 0
      ? resolvedSummary.missingScheduleWarnings
      : missingScheduleWarningsProp;
  const contactConflictWarnings =
    headerWarnings || contactConflictWarningsProp.length === 0
      ? resolvedSummary.contactConflictWarnings
      : contactConflictWarningsProp;
  const missingContactWarnings =
    headerWarnings || missingContactWarningsProp.length === 0
      ? resolvedSummary.missingContactWarnings
      : missingContactWarningsProp;
  const primaryDuplicateWarning =
    primaryDuplicateWarningProp ?? resolvedSummary.primaryDuplicateWarning;

  const hasMissingScheduleWarning = missingScheduleWarnings.length > 0;
  const resolveWarningTargetRow = (entries: ImportRowWarningEntry[]) => {
    const firstRowId = entries[0]?.rowId;
    return (firstRowId && allRows?.find((r) => r.id === firstRowId)) || rawRow;
  };
  const conflictTargetRow = resolveWarningTargetRow(contactConflictWarnings);
  const missingContactTargetRow =
    resolveWarningTargetRow(missingContactWarnings) || rawRow;
  const {
    missingCustomerInfo,
    hasMissingCustomerWarning,
    missingCustomerDescription,
  } = resolvedSummary;

  return (
    <>
      {duplicateWarningCount > 0 && (
        <Alert
          type="warning"
          showIcon
          icon={<WarningOutlined className="text-amber-600 text-lg" />}
          className="rounded-xl border border-amber-300 bg-amber-50/90 shadow-xs"
          title={
            <span className="font-bold text-amber-950 text-xs uppercase tracking-wide">
              Cảnh báo trùng lặp hồ sơ đang hoạt động
            </span>
          }
          description={
            <div className="text-xs text-amber-900 mt-0.5 space-y-1">
              <div>
                Phát hiện <strong>{duplicateWarningCount}</strong> dòng có thông
                tin trùng với hồ sơ đang chạy trong hệ thống. Hệ thống vẫn cho
                phép nhập (để phục vụ tour ghép / tour series), nhưng vui lòng
                kiểm tra kỹ trước khi xác nhận để tránh trùng lặp không mong
                muốn.
              </div>
              {duplicateWarnings.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {duplicateWarnings.map((item, idx) => (
                    <Tag
                      key={idx}
                      color="warning"
                      className="border-amber-300 bg-white/80 text-amber-900 font-mono text-[11px]"
                    >
                      Dòng {item.rowNumber ?? idx + 1}: Trùng [
                      {item.warning.existingDossierCode}]
                    </Tag>
                  ))}
                </div>
              )}
            </div>
          }
        />
      )}

      {contactConflictWarnings.length > 0 && (
        <Alert
          type="warning"
          showIcon
          icon={<WarningOutlined className="text-amber-600 text-lg" />}
          className="rounded-xl border border-amber-300 bg-amber-50/90 shadow-xs"
          title={
            <span className="font-bold text-amber-950 text-xs uppercase tracking-wide">
              Cảnh báo xung đột định danh khách hàng
            </span>
          }
          description={
            <div className="text-xs text-amber-900 mt-0.5 space-y-1.5">
              {contactConflictWarnings.map((item, idx) => (
                <div key={idx}>{item.warning?.message}</div>
              ))}
              {onEditMetadata && conflictTargetRow && (
                <div>
                  <Button
                    size="small"
                    icon={<EditOutlined />}
                    onClick={() => onEditMetadata(conflictTargetRow)}
                    className="text-xs font-semibold rounded-lg"
                  >
                    Sửa thông tin khách
                  </Button>
                </div>
              )}
            </div>
          }
        />
      )}

      {hasMissingCustomerWarning && (
        <Alert
          type={missingCustomerInfo.missingName ? "error" : "warning"}
          showIcon
          icon={
            <WarningOutlined
              className={
                missingCustomerInfo.missingName
                  ? "text-[var(--color-danger)] text-base"
                  : "text-[var(--color-warning)] text-base"
              }
            />
          }
          className={
            missingCustomerInfo.missingName
              ? "rounded-xl border border-[var(--color-danger-border)] bg-[var(--color-danger-soft)] shadow-xs"
              : "rounded-xl border border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] shadow-xs"
          }
          title={
            <span className="font-bold text-[var(--color-text)] text-xs uppercase tracking-wide">
              {missingCustomerInfo.missingName
                ? "Thiếu thông tin khách hàng (Bắt buộc)"
                : "Thiếu thông tin liên hệ khách hàng"}
            </span>
          }
          description={
            <div className="text-xs text-[var(--color-text-muted)] mt-0.5 flex flex-wrap items-center justify-between gap-2">
              <span>{missingCustomerDescription}</span>
              {onEditMetadata && missingContactTargetRow && (
                <Button
                  size="small"
                  icon={<EditOutlined />}
                  onClick={() => onEditMetadata(missingContactTargetRow)}
                  className="text-xs font-semibold rounded-lg"
                >
                  {missingCustomerInfo.missingName
                    ? "Bổ sung thông tin KH"
                    : "Bổ sung liên hệ"}
                </Button>
              )}
            </div>
          }
        />
      )}

      <div className="bg-white border border-[var(--color-border)] rounded-xl p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--color-divider)]">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-primary-950)] bg-[var(--color-primary-soft)] px-2.5 py-0.5 rounded-full border border-emerald-200/60">
                Thẻ 1: Thông tin Tour & Khách hàng
              </span>
              <Tag className="font-semibold text-xs m-0 border border-emerald-300 bg-[var(--color-primary-soft)] text-[var(--color-primary-900)]">
                Mảng: {metadata.businessLine || "TOUR"}
              </Tag>
              <Tag className="font-semibold text-xs m-0 border border-slate-300 bg-[var(--color-surface-muted)] text-slate-700">
                Loại hình: {metadata.marketType || "NỘI ĐỊA"}
              </Tag>

              {hasMissingScheduleWarning && (
                <Tooltip
                  title={
                    missingScheduleWarnings[0]?.warning?.message ||
                    "Chưa trích xuất được ngày khởi hành / kết thúc từ file. Bấm Chỉnh sửa thông tin để bổ sung hoặc cập nhật sau khi tạo hồ sơ."
                  }
                >
                  <Tag
                    icon={
                      <WarningOutlined className="text-[var(--color-warning)]" />
                    }
                    className="font-semibold text-xs m-0 border border-[var(--color-warning)]/40 bg-[var(--color-warning-soft)] text-[var(--color-text)] px-2.5 py-0.5 rounded-full inline-flex items-center gap-1"
                  >
                    Chưa có ngày lịch trình
                  </Tag>
                </Tooltip>
              )}

              {primaryDuplicateWarning && (
                <Tooltip
                  title={
                    <div>
                      <div>
                        {primaryDuplicateWarning.message ||
                          `Hồ sơ "${primaryDuplicateWarning.existingDossierCode || ""}" đang hoạt động trong hệ thống. Nhập tiếp sẽ tạo thêm một bản ghi mới.`}
                      </div>
                      {primaryDuplicateWarning.existingDossierId && (
                        <div className="mt-1 text-slate-300 text-[11px]">
                          Nhấp để mở xem hồ sơ đang chạy (tab mới)
                        </div>
                      )}
                    </div>
                  }
                >
                  <Tag
                    icon={<WarningOutlined className="text-amber-600" />}
                    className="font-bold text-xs m-0 border border-amber-400 bg-amber-100 text-amber-950 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 cursor-pointer hover:bg-amber-200 transition-colors"
                    onClick={() => {
                      if (primaryDuplicateWarning.existingDossierId) {
                        window.open(
                          `/dossiers/${primaryDuplicateWarning.existingDossierId}`,
                          "_blank",
                        );
                      }
                    }}
                  >
                    ⚠️ Trùng hồ sơ hiện có
                    {primaryDuplicateWarning.existingDossierCode && (
                      <span className="font-mono text-amber-900 font-bold ml-1">
                        [{primaryDuplicateWarning.existingDossierCode}]
                      </span>
                    )}
                  </Tag>
                </Tooltip>
              )}
            </div>
            <h3 className="text-base font-bold text-slate-900 mb-0 pt-0.5">
              {metadata.tourName || "Dự toán Tour SkyLux"}
            </h3>
          </div>

          {onEditMetadata && rawRow && (
            <Button
              type="default"
              icon={<EditOutlined />}
              size="small"
              className="text-xs font-semibold rounded-lg hover:border-emerald-600 hover:text-emerald-700"
              onClick={() => onEditMetadata(rawRow)}
            >
              Chỉnh sửa thông tin
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 pt-3.5 text-xs divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-divider)]">
          <div
            data-testid="import-customer-summary-column"
            className="pt-2 sm:pt-0 sm:px-3 first:pl-0 min-w-0"
          >
            <div className="text-[var(--color-text-muted)] font-medium text-[11px] mb-1 uppercase tracking-wider">
              Khách hàng
            </div>
            <div
              className={`font-bold text-sm truncate ${
                missingCustomerInfo.missingName
                  ? "text-[var(--color-danger)]"
                  : "text-[var(--color-text)]"
              }`}
            >
              {missingCustomerInfo.missingName
                ? "Chưa có tên khách hàng"
                : metadata.customerName}
            </div>
            <div
              className={`mt-0.5 ${
                missingCustomerInfo.missingPhone
                  ? "text-[var(--color-warning-strong)] font-medium"
                  : "text-[var(--color-text-soft)]"
              }`}
            >
              {!missingCustomerInfo.missingPhone
                ? `SĐT: ${metadata.phone}`
                : "Chưa có SĐT"}
            </div>
            <div
              className={`mt-0.5 truncate ${
                missingCustomerInfo.missingEmail
                  ? "text-[var(--color-warning-strong)] font-medium"
                  : "text-[var(--color-text-soft)]"
              }`}
              title={
                !missingCustomerInfo.missingEmail ? metadata.email : undefined
              }
            >
              {!missingCustomerInfo.missingEmail
                ? `Email: ${metadata.email}`
                : "Chưa có Email"}
            </div>
            {metadata.customerStatus === "EXISTING" ? (
              <Tag
                icon={<CheckCircleOutlined className="text-[11px]" />}
                className="font-medium text-[11px] rounded-md px-2 py-0.5 border border-[var(--color-success-border)] bg-[var(--color-primary-soft)] text-[var(--color-primary-900)] mt-1.5 inline-flex items-center gap-1"
              >
                Khách hàng có sẵn (Tái sử dụng)
              </Tag>
            ) : (
              <Tag
                icon={<PlusCircleOutlined className="text-[11px]" />}
                className="font-medium text-[11px] rounded-md px-2 py-0.5 border border-[var(--color-warning-border)] bg-[var(--color-warning-soft)] text-[var(--color-warning-strong)] mt-1.5 inline-flex items-center gap-1"
              >
                Tạo KH mới khi xác nhận
              </Tag>
            )}
          </div>

          <div className="pt-2 sm:pt-0 sm:px-3">
            <div className="text-[var(--color-text-muted)] font-medium text-[11px] mb-1 uppercase tracking-wider">
              Tuyến hành trình & Thời gian
            </div>
            <div className="font-bold text-slate-800">
              {metadata.route || "-"}
            </div>
            <div className="text-[var(--color-primary-700)] font-semibold mt-0.5">
              {metadata.tourDuration || "-"}
            </div>
          </div>

          <div
            data-testid="import-departure-summary-column"
            className="pt-2 sm:pt-0 sm:px-3"
          >
            <div className="text-[var(--color-text-muted)] font-medium text-[11px] mb-1 uppercase tracking-wider">
              Thời gian khởi hành
            </div>
            <div className="font-bold text-[var(--color-text)]">
              {formatScheduleDateDisplay(metadata.startDate)} &rarr;{" "}
              {formatScheduleDateDisplay(metadata.endDate)}
            </div>
          </div>

          <div className="pt-2 sm:pt-0 sm:px-3">
            <div className="text-[var(--color-text-muted)] font-medium text-[11px] mb-1 uppercase tracking-wider">
              Quy mô đoàn & Cấu thành
            </div>
            <div className="font-bold text-[var(--color-primary-950)] text-sm tabular-nums font-mono">
              {totalPax} khách (PAX)
            </div>
            <div className="text-[var(--color-text-soft)] mt-0.5">
              {costCount} dịch vụ cấu thành
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
