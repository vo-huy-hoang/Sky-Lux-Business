"use client";

import { useFinancialTaxRates } from '@/lib/stores/financial-tax-store';
import React, { useState, useMemo } from "react";
import { Alert, App, Button, Pagination, Spin } from "antd";
import {
  BarChartOutlined,
  CalculatorOutlined,
  FileExcelOutlined,
  TableOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { reconcileEstimateValuation } from "@/lib/estimate-valuation";
import { getImportRequiredWarnings } from "@/lib/import-required-fields";
import {
  ImportRow,
  ImportSession,
  PaginatedImportErrorsResponse,
  PaginatedImportRowsResponse,
} from "@/types/import";
import { useImportStagingMutation } from "../hooks/useImportFlow";
import {
  calculateImportSummary,
  useImportValidation,
} from "../hooks/useImportValidation";
import {
  ImportCostPreviewTable,
  ImportCostSummaryTable,
  ImportMetadataSummaryCard,
  ImportRawExcelTable,
  ImportReconciliationBar,
  ImportRevenuePreviewTable,
  ImportValidationErrorBanner,
  PreviewStatusFilter,
  ReconciliationChoice,
} from "./preview";

export type UpdateRowStagingHandler = (
  rowId: string,
  rawData: Record<string, unknown>,
  options?: { successMessage?: string; errorMessage?: string },
) => Promise<unknown>;

export interface ImportPreviewTableProps {
  session?: ImportSession;
  previewData?: PaginatedImportRowsResponse;
  errorsData?: PaginatedImportErrorsResponse;
  isLoading?: boolean;
  onEditMetadata?: (row: ImportRow) => void;
  onUpdateRowStaging?: UpdateRowStagingHandler;
  onPageChange?: (page: number, pageSize: number) => void;
}

type PreviewTab = "ALL" | "REVENUE" | "COST" | "SUMMARY" | "RAW";

const PREVIEW_TABS: Array<{
  key: PreviewTab;
  label: string;
  icon?: React.ReactNode;
}> = [
  { key: "ALL", label: "Tất cả (3 thẻ)", icon: <TableOutlined className="text-xs" /> },
  { key: "REVENUE", label: "1. Doanh thu", icon: <BarChartOutlined className="text-xs" /> },
  { key: "COST", label: "2. Chi phí dịch vụ", icon: <FileExcelOutlined className="text-xs" /> },
  { key: "SUMMARY", label: "3. Tổng hợp chi phí", icon: <CalculatorOutlined className="text-xs" /> },
  { key: "RAW", label: "Dữ liệu thô Excel" },
];

export function ImportPreviewTable({
  session,
  previewData,
  isLoading,
  onEditMetadata,
  onUpdateRowStaging,
  onPageChange,
}: ImportPreviewTableProps) {
  const rates = useFinancialTaxRates();
  const { message } = App.useApp();
  const fallbackStagingMutation = useImportStagingMutation();

  const [activeTab, setActiveTab] = useState<PreviewTab>("SUMMARY");
  const [statusFilter, setStatusFilter] = useState<PreviewStatusFilter>("ALL");
  const [vatOverrides, setVatOverrides] = useState<Record<string, number>>({});
  const [reconciliationChoice, setReconciliationChoice] =
    useState<ReconciliationChoice>("USE_CALCULATED_ITEMS");
  const [isSavingChanges, setIsSavingChanges] = useState(false);
  const requiredWarnings = (previewData?.data || [])
    .map((row) => ({ row, messages: getImportRequiredWarnings(row, session?.template?.mappingConfig) }))
    .filter((item) => item.messages.length > 0);
  const needsRevalidation = session?.status === "READY_FOR_REVIEW" &&
    typeof session.summary?.requiredFieldErrorRows !== "number";

  const persistRowStaging = async (
    rowId: string,
    rawData: Record<string, unknown>,
    options?: { successMessage?: string; errorMessage?: string },
  ) => {
    if (onUpdateRowStaging) {
      return onUpdateRowStaging(rowId, rawData, options);
    }
    if (!session?.id) return undefined;
    return fallbackStagingMutation.mutateAsync({
      sessionId: session.id,
      rowId,
      rawData,
      successMessage: options?.successMessage,
      errorMessage: options?.errorMessage,
    });
  };

  const {
    validCount,
    errorCount,
    warningCount,
    totalCount,
    revenues: allRevenues,
    costs: allCosts,
    totalRevenue,
    totalPax,
    sourceSummary,
    rawRow,
    isCustomerBudget,
    metadata,
    financialReconciliation: hookReconciliation,
    headerWarnings,
  } = useImportValidation(previewData, session);

  const costsWithOverrides = useMemo(
    () =>
      allCosts.map((c) =>
        vatOverrides[c.id] !== undefined
          ? { ...c, vatRate: vatOverrides[c.id] }
          : c,
      ),
    [allCosts, vatOverrides],
  );

  const { lookupWarnings, primaryDuplicateWarning } = headerWarnings;

  const summary = useMemo(
    () => calculateImportSummary(allRevenues, costsWithOverrides, rates),
    [allRevenues, costsWithOverrides, rates],
  );

  const totalCost = useMemo(
    () =>
      costsWithOverrides.reduce(
        (sum, item) => sum + (Number(item.totalAmount) || 0),
        0,
      ),
    [costsWithOverrides],
  );

  const currentReconciliation = useMemo(() => {
    const recon = reconcileEstimateValuation(
      allRevenues,
      costsWithOverrides,
      sourceSummary,
      rates,
    );

    return {
      calculatedRevenue: totalRevenue,
      calculatedCost: totalCost,
      calculatedGrossProfit: recon.calculatedProfit,
      calculatedProfitMarginPercent: recon.calculatedMargin,
      revenueDelta: recon.revenueDelta,
      costDelta: recon.costDelta,
      profitDelta: recon.profitDelta,
      status: recon.status,
      warnings: hookReconciliation.warnings || [],
    };
  }, [
    totalRevenue,
    totalCost,
    allRevenues,
    costsWithOverrides,
    sourceSummary,
    hookReconciliation.warnings,
    rates,
  ]);

  const filteredRevenues = useMemo(() => {
    if (statusFilter === "ALL") return allRevenues;
    return allRevenues.filter((item) => item.status === statusFilter);
  }, [statusFilter, allRevenues]);

  const filteredCosts = useMemo(() => {
    if (statusFilter === "ALL") return costsWithOverrides;
    return costsWithOverrides.filter((item) => item.status === statusFilter);
  }, [statusFilter, costsWithOverrides]);

  const costGroups = useMemo(() => {
    const groups: Record<string, typeof costsWithOverrides> = {};
    filteredCosts.forEach((item) => {
      const groupName = item.categoryGroup || "DỊCH VỤ";
      if (!groups[groupName]) groups[groupName] = [];
      groups[groupName].push(item);
    });
    return groups;
  }, [filteredCosts]);

  const handleSaveDescription = async (
    lineIdx: number,
    nextDescription: string,
  ): Promise<boolean> => {
    if (!session?.id || !rawRow?.id) return false;
    const rawCostLines = [...(rawRow.rawData?.__costLines || [])];
    if (!rawCostLines[lineIdx]) return false;

    rawCostLines[lineIdx] = {
      ...rawCostLines[lineIdx],
      description: nextDescription,
    };
    try {
      await persistRowStaging(
        rawRow.id,
        { ...(rawRow.rawData || {}), __costLines: rawCostLines },
        {
          successMessage: "Đã cập nhật tên dịch vụ",
          errorMessage: "Không thể cập nhật tên dịch vụ",
        },
      );
      return true;
    } catch {
      return false;
    }
  };

  const handleDeleteCostLine = async (lineIdx: number) => {
    if (!session?.id || !rawRow?.id) return;
    const rawCostLines = [...(rawRow.rawData?.__costLines || [])];
    rawCostLines.splice(lineIdx, 1);
    try {
      await persistRowStaging(
        rawRow.id,
        { ...(rawRow.rawData || {}), __costLines: rawCostLines },
        {
          successMessage: "Đã xóa dòng dịch vụ khỏi dự toán",
          errorMessage: "Không thể xóa dòng dịch vụ",
        },
      );
    } catch {
      // Error toast handled by mutation
    }
  };

  const handleVatChange = (lineId: string, rate: number) => {
    setVatOverrides((prev) => ({ ...prev, [lineId]: rate }));
  };

  const handleBulkApplyVat = (rate: number) => {
    const newOverrides = { ...vatOverrides };
    allCosts.forEach((c) => {
      if (c.isVatSection || /CÓ\s*VAT/i.test(c.categoryGroup || "")) {
        newOverrides[c.id] = rate;
      }
    });
    setVatOverrides(newOverrides);
    message?.info?.(
      `Đã áp dụng mức thuế VAT ${rate}% cho toàn bộ Mục I (bấm 'Lưu thay đổi thuế' để lưu)`,
    );
  };

  const handleSaveVatChanges = async () => {
    if (!session?.id || !rawRow?.id) return;
    setIsSavingChanges(true);
    try {
      const rawCostLines = rawRow.rawData?.__costLines || [];
      const updatedCostLines = rawCostLines.map((line: any, idx: number) => {
        const lineId = `cost-${idx}`;
        return vatOverrides[lineId] !== undefined
          ? { ...line, vatRate: vatOverrides[lineId] }
          : line;
      });

      await persistRowStaging(
        rawRow.id,
        {
          ...(rawRow.rawData || {}),
          __costLines: updatedCostLines,
          __reconciliationResolution: reconciliationChoice,
        },
        {
          successMessage:
            "Đã lưu mức thuế và tự động chạy lại đối soát tài chính",
          errorMessage: "Không thể lưu thay đổi thuế",
        },
      );
      setVatOverrides({});
    } catch {
      // Error toast handled by mutation
    } finally {
      setIsSavingChanges(false);
    }
  };

  const handleReconciliationChoiceChange = async (
    choice: ReconciliationChoice,
  ) => {
    setReconciliationChoice(choice);
    if (!session?.id || !rawRow?.id) return;
    try {
      await persistRowStaging(
        rawRow.id,
        { ...(rawRow.rawData || {}), __reconciliationResolution: choice },
        { successMessage: "Đã ghi nhận phương án giải quyết đối soát" },
      );
    } catch {
      // Continue with local selection
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 border-b border-[var(--color-divider)] pb-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-slate-800">
            4. Xem trước dữ liệu dự toán (Kiểm soát 3 thẻ chuyên sâu)
          </span>
          {isLoading && <Spin size="small" />}
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs">
          {PREVIEW_TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`${
                  tab.key === "RAW" ? "px-2.5" : "px-3"
                } py-1.5 rounded-lg font-semibold transition-all cursor-pointer border-0 flex items-center gap-1.5 ${
                  isActive
                    ? tab.key === "RAW"
                      ? "bg-white text-slate-800 shadow-xs"
                      : "bg-white text-emerald-800 shadow-xs"
                    : "bg-transparent text-slate-600 hover:text-slate-800"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>
      {lookupWarnings.length > 0 && (
        <Alert
          type="warning"
          showIcon
          icon={
            <WarningOutlined
              aria-hidden="true"
              className="text-[var(--color-warning)] text-[15px]"
            />
          }
          className="rounded-lg border-0 bg-[var(--color-warning-soft)]"
          title={
            <span className="font-bold text-[var(--color-text)] text-xs uppercase tracking-wide">
              Cảnh báo tra cứu dữ liệu trước khi xác nhận
            </span>
          }
          description={
            <ul className="text-xs text-[var(--color-text-muted)] mt-1 space-y-1 list-disc pl-4">
              {Array.from(
                new Set(
                  lookupWarnings
                    .map((item) => item.warning?.message)
                    .filter(Boolean),
                ),
              ).map((msg, idx) => (
                <li key={idx}>{msg}</li>
              ))}
            </ul>
          }
        />
      )}

      {(requiredWarnings.length > 0 || (session?.summary?.requiredFieldErrorRows ?? 0) > 0) && (
        <Alert
          type="error"
          showIcon
          title="Thiếu thông tin bắt buộc hoặc loại hình không hợp lệ"
          description={
            <div className="space-y-2">
              <div>Vui lòng bổ sung tên khách hàng, email, số điện thoại và chọn đúng loại hình trước khi import.</div>
              {requiredWarnings.map(({ row, messages }) => (
                <div key={row.id} className="flex flex-wrap items-center gap-2">
                  <span>Dòng {row.rowNumber}: {messages.join(" ")}</span>
                  {onEditMetadata && <Button size="small" onClick={() => onEditMetadata(row)}>Chỉnh sửa thông tin</Button>}
                </div>
              ))}
            </div>
          }
        />
      )}
      {needsRevalidation && (
        <Alert type="info" showIcon title="Vui lòng bấm Kiểm tra file để áp dụng quy tắc thông tin bắt buộc." />
      )}

      <ImportMetadataSummaryCard
        metadata={metadata}
        totalPax={totalPax}
        costCount={allCosts.length}
        rawRow={rawRow}
        allRows={previewData?.data}
        isCustomerBudget={isCustomerBudget}
        headerWarnings={headerWarnings}
        onEditMetadata={onEditMetadata}
      />

      <ImportValidationErrorBanner
        totalCount={totalCount}
        validCount={validCount}
        warningCount={warningCount}
        errorCount={errorCount}
        importErrorRowCount={session?.errorRows ?? 0}
        headerIssueGroupCount={headerWarnings.issueGroupCount}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
      />

      {(activeTab === "ALL" || activeTab === "REVENUE") && (
        <ImportRevenuePreviewTable
          rows={filteredRevenues}
          totalPax={totalPax}
          totalRevenue={totalRevenue}
        />
      )}

      {(activeTab === "ALL" || activeTab === "COST") && (
        <ImportCostPreviewTable
          costGroups={costGroups}
          totalCost={totalCost}
          errorCount={errorCount}
          vatOverrides={vatOverrides}
          hasPendingVatChanges={Object.keys(vatOverrides).length > 0}
          isSavingChanges={isSavingChanges}
          onBulkApplyVat={handleBulkApplyVat}
          onSaveVatChanges={handleSaveVatChanges}
          onVatChange={handleVatChange}
          onSaveDescription={handleSaveDescription}
          onDeleteCostLine={handleDeleteCostLine}
        />
      )}

      {(activeTab === "ALL" || activeTab === "SUMMARY") && (
        <ImportCostSummaryTable summary={summary} />
      )}

      <ImportReconciliationBar
        sourceSummary={sourceSummary}
        reconciliation={currentReconciliation}
        reconciliationChoice={reconciliationChoice}
        onReconciliationChoiceChange={handleReconciliationChoiceChange}
      />

      {activeTab === "RAW" && (
        <ImportRawExcelTable
          rows={allCosts}
          primaryDuplicateWarning={primaryDuplicateWarning}
        />
      )}
      {onPageChange && previewData?.meta && previewData.meta.totalPages > 1 && (
        <Pagination
          current={previewData.meta.page}
          pageSize={previewData.meta.pageSize}
          total={previewData.meta.total}
          showSizeChanger={false}
          onChange={onPageChange}
        />
      )}
    </section>
  );
}

export default ImportPreviewTable;
