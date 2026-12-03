"use client";

import React from "react";
import { Col, Row } from "antd";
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
    <div className="space-y-4 pb-28 max-w-[1600px] mx-auto">
      {/* Page Title & Subtitle */}
      <div>
        <h2 className="text-xl font-bold text-slate-900 tracking-tight mb-0.5">
          Import dự toán Excel
        </h2>
        <p className="text-xs text-slate-500 mb-0">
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

          {flow.currentSessionId && (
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
                />
              </>
            )
          )}
        </Col>

        {/* Right Column: Lưu ý kiểm tra dữ liệu & 5. Kết quả kiểm tra */}
        <Col xs={24} xl={7}>
          {flow.currentSessionId && (
            <ImportErrorSidebar
              session={flow.session}
              previewData={flow.previewData}
              errorsData={flow.errorsData}
            />
          )}
        </Col>
      </Row>

      {/* Bottom Floating Action Bar */}
      {flow.currentSessionId && flow.session?.status !== "CONFIRMED" && (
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
      {flow.currentSessionId && (
        <RowEditModal
          visible={flow.isEditModalOpen}
          sessionId={flow.currentSessionId}
          row={flow.editingRow}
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
