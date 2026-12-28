"use client";

import React from "react";
import { Button, Col, Row } from "antd";
import {
  ExclamationCircleOutlined,
  ReloadOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { useImportFlow } from "./hooks/useImportFlow";
import {
  ImportConfirmedResult,
  ImportErrorSidebar,
  ImportFloatingActionBar,
  ImportPreviewTable,
  ImportSelectedFileCard,
  ImportUploadZone,
  RowEditModal,
} from "./components";

export default function ImportsPage() {
  const flow = useImportFlow();

  const handleResetSession = () => {
    flow.resetSession();
  };

  return (
    <div className="imports-page space-y-4 pb-28 max-w-[1600px]">
      {/* Page Title & Subtitle */}
      <div>
        <h2 className="text-xl font-bold text-[var(--color-text)] tracking-tight mb-0.5">
          Import dự toán Excel
        </h2>
        <p className="text-xs text-[var(--color-text-muted)] mb-0">
          Tạo dự toán mới bằng cách import file Excel theo mẫu chuẩn của SkyLux
          Travel.
        </p>
      </div>

      {/* Main 2-Column Grid matching 100% reference mockup */}
      <Row gutter={[16, 16]}>
        {/* Left Column: Sections 1, 2, 3, 4 */}
        <Col xs={24} xl={17} className="space-y-4">
          {/* 1. Tải mẫu file dự toán chuẩn & 2. Tải lên file dự toán */}
          <ImportUploadZone
            onDownloadSample={flow.handleDownloadSample}
            onUploadFile={(file) => flow.uploadMutation.mutate(file)}
            isUploading={flow.uploadMutation.isPending}
          />

          {flow.currentSessionId && flow.hasSessionLoadError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-xs"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <ExclamationCircleOutlined className="mt-0.5 text-[15px] text-[var(--color-danger)] shrink-0" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-[var(--color-text)] m-0">
                      {flow.sessionLoadErrorMessage}
                    </h3>
                    <p className="text-xs text-[var(--color-text-muted)] m-0 leading-relaxed">
                      {flow.isSessionNotFoundOrForbidden
                        ? "Phiên import này không tồn tại, đã hết hạn hoặc thuộc về tài khoản khác. Vui lòng đặt lại phiên để tải lên tệp Excel mới."
                        : "Đã xảy ra sự cố khi tải dữ liệu phiên import. Bạn có thể thử lại hoặc đặt lại phiên để tải lên tệp mới."}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!flow.isSessionNotFoundOrForbidden && (
                    <Button
                      icon={<ReloadOutlined />}
                      onClick={() => {
                        flow.refetchSession();
                        flow.refetchPreview();
                      }}
                      className="border-[var(--color-border)] text-[var(--color-text)]"
                    >
                      Thử lại
                    </Button>
                  )}
                  <Button
                    type="primary"
                    icon={<UploadOutlined />}
                    onClick={handleResetSession}
                    className="skylux-primary-button"
                  >
                    Tải lên tệp mới
                  </Button>
                </div>
              </div>
            </div>
          )}

          {flow.currentSessionId && !flow.hasSessionLoadError && (
            flow.session?.status === "CONFIRMED" ? (
              <ImportConfirmedResult
                session={flow.session}
                confirmedResult={flow.confirmedResult}
                onResetSession={handleResetSession}
              />
            ) : (
              <>
                {/* 3. File đã chọn */}
                <ImportSelectedFileCard
                  session={flow.session}
                  onResetSession={handleResetSession}
                />

                {/* 4. Xem trước dữ liệu (10 dòng đầu tiên) */}
                <ImportPreviewTable
                  session={flow.session}
                  previewData={flow.previewData}
                  errorsData={flow.errorsData}
                  isLoading={flow.isLoadingPreview || flow.isLoadingSession}
                  onEditMetadata={flow.handleRowEdit}
                  onUpdateRowStaging={flow.updateRowStaging}
                  onPageChange={(page, pageSize) => {
                    if (pageSize !== flow.pageSize) flow.setPageSize(pageSize);
                    flow.setPage(page);
                  }}
                />
              </>
            )
          )}
        </Col>

        {/* Right Column: Lưu ý kiểm tra dữ liệu & 5. Kết quả kiểm tra */}
        <Col xs={24} xl={7} className="imports-validation-sidebar">
          {flow.currentSessionId && !flow.hasSessionLoadError && (
            <ImportErrorSidebar
              session={flow.session}
              previewData={flow.previewData}
              errorsData={flow.errorsData}
            />
          )}
        </Col>
      </Row>

      {/* Bottom Floating Action Bar */}
      {flow.currentSessionId &&
        !flow.hasSessionLoadError &&
        flow.session?.status !== "CONFIRMED" && (
        <ImportFloatingActionBar
          session={flow.session}
          previewData={flow.previewData}
          isValidating={flow.validateMutation.isPending}
          isConfirming={flow.confirmMutation.isPending}
          canConfirm={flow.canConfirm}
          onValidate={() => flow.validateMutation.mutate()}
          onConfirm={() => flow.confirmMutation.mutate()}
          onResetSession={handleResetSession}
        />
      )}

      {/* Row / Tour Metadata Edit Modal */}
      {flow.currentSessionId && !flow.hasSessionLoadError && (
        <RowEditModal
          visible={flow.isEditModalOpen}
          sessionId={flow.currentSessionId}
          row={flow.editingRow}
          mappingConfig={flow.session?.template?.mappingConfig}
          onClose={() => flow.setIsEditModalOpen(false)}
          onSuccess={() => {
            flow.refetchPreview();
            flow.refetchSession();
          }}
        />
      )}
    </div>
  );
}
