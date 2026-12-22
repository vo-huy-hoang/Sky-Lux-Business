"use client";

import React from "react";
import { Alert } from "antd";
import { useDossierDetail } from "@/hooks/dossiers";
import { useDossierFinanceSummary } from "@/hooks/use-payments";
import { EstimateStatus } from "@/types/estimate";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useWorkflowHistory } from "@/hooks/workflow";
import {
  DossierActionModal,
  DossierDetailTabs,
  DossierHeader,
  DossierStepsCard,
  DossierSummaryCards,
  DossierWorkflowActionBar,
  useDossierWorkflowActions,
  useDossierActiveEstimate,
  useDossierFinancials,
  useDossierUIStore,
} from "./detail";
import { getDossierStatusMeta } from '@/lib/dossier-status-metadata';

const VALID_DOSSIER_TABS = new Set([
  "overview",
  "revenue",
  "cost",
  "documents",
  "payments",
  "change-requests",
  "discussion",
]);

export interface DossierDetailViewProps {
  dossierId: string;
  isDrawer?: boolean;
  initialTab?: string;
  onClose?: () => void;
}

export default function DossierDetailView({
  dossierId,
  isDrawer = false,
  initialTab,
  onClose,
}: DossierDetailViewProps) {
  // TICKET-53.1 & Deep-linking: Reset UI store state when switching dossiers or unmounting, and apply initialTab if valid
  React.useEffect(() => {
    useDossierUIStore.getState().resetUIState();
    if (initialTab && VALID_DOSSIER_TABS.has(initialTab)) {
      useDossierUIStore.getState().setActiveTab(initialTab);
    }
    return () => {
      useDossierUIStore.getState().resetUIState();
    };
  }, [dossierId, initialTab]);

  const isOperator = useAuthStore((state) => state.isOperator());
  const isCeoAdmin = useAuthStore((state) => state.isExecutiveAdmin());
  const isSales = useAuthStore((state) => state.isSales());

  const dossierQuery = useDossierDetail(dossierId);
  const {
    currentEstimate,
    estimate,
    estimates,
    isLoadingEstimate,
    isEstimatesLoading,
    refetch: refetchEstimates,
  } = useDossierActiveEstimate(dossierId);

  const workflowHistoryQuery = useWorkflowHistory(dossierId);
  const workflowHistory = workflowHistoryQuery.data?.data || [];

  const dossier = dossierQuery.data;
  const financeSummaryQuery = useDossierFinanceSummary(dossierId);
  const totalPaid = Number(financeSummaryQuery.data?.data?.totalPaid ?? 0);
  const hasPayments =
    totalPaid > 0 ||
    Boolean((dossier as any)?.hasPayments) ||
    Number((dossier as any)?.totalPaid ?? 0) > 0;

  // Workflow Actions Hook (TanStack mutations & Zustand UI modal synchronization)
  const workflow = useDossierWorkflowActions({
    dossierId,
    isCeoAdmin,
    onClose,
    refetchAll: () => {
      dossierQuery.refetch();
      refetchEstimates();
      workflowHistoryQuery.refetch();
    },
  });

  // Financial calculations (Memoized deep seam)
  const { revenue } = useDossierFinancials(estimate);
  const meta = getDossierStatusMeta(
    dossier?.status || estimate?.status || EstimateStatus.DRAFT,
  );

  if (dossierQuery.isError) {
    return (
      <Alert
        type="error"
        showIcon
        title="Không thể tải chi tiết hồ sơ"
        description="Hồ sơ không tồn tại hoặc API chưa phản hồi."
      />
    );
  }

  const dossierStatus = dossier?.status;
  const canOperate = isOperator || isCeoAdmin;

  return (
    <div className={`space-y-4 ${isDrawer ? "pb-24" : "pb-20"}`}>
      {/* 1. Header / Breadcrumb */}
      <DossierHeader
        dossier={dossier}
        isDrawer={isDrawer}
        isOperator={isOperator}
        isCeoAdmin={isCeoAdmin}
        hasPayments={hasPayments}
        currentEstimate={estimate || currentEstimate}
        hasOriginalFile={estimates.some((item) => Boolean(item.sourceImportSessionId))}
        isLoadingEstimate={isEstimatesLoading}
        onDeleted={onClose}
      />

      {/* 2. Quy trình duyệt hồ sơ (Steps) */}
      <DossierStepsCard
        isLoading={isEstimatesLoading}
        currentEstimate={currentEstimate}
        estimate={estimate}
        dossier={dossier}
        workflowHistory={workflowHistory}
        meta={meta}
        dossierStatus={dossierStatus}
      />

      {/* 3. Lưới 9 thẻ chỉ số tài chính & điều hành */}
      <DossierSummaryCards
        dossier={dossier}
        estimate={estimate}
        currentEstimate={currentEstimate}
        revenue={revenue}
        meta={meta}
        isDrawer={isDrawer}
      />

      {/* 4. Khung Tabs chi tiết (Ghi chú điều hành, chi phí & lợi nhuận nằm trong tab tương ứng) */}
      <DossierDetailTabs
        estimate={estimate}
        estimateLoading={isLoadingEstimate}
        dossierId={dossierId}
        dossier={dossier}
        isLocked={dossier?.status === "LOCKED"}
      />

      {/* 5. Thanh nút bấm thao tác cố định theo vai trò */}
      <DossierWorkflowActionBar
        dossierStatus={dossierStatus}
        isDrawer={isDrawer}
        canOperate={canOperate}

        isSales={isSales}
        isCeoAdmin={isCeoAdmin}
        isActionLoading={workflow.isActionLoading}
        onStartReview={workflow.handleStartReview}
        onReturnToOperations={workflow.handleReturnToOperations}
        onSubmit={workflow.handleSubmit}
        onResubmit={workflow.handleResubmit}
        onOpenModal={(action) => workflow.setModalAction(action)}
      />

      {/* 6. Modal xác nhận hành động duyệt / yêu cầu bổ sung */}
      <DossierActionModal
        isActionLoading={workflow.isActionLoading}
        isCeoAdmin={isCeoAdmin}
        onConfirm={workflow.handleExecuteModalAction}
      />
    </div>
  );
}
