"use client";

import React, { useEffect, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import { Card, Empty, Grid, Skeleton, Tabs, Tag } from "antd";
import { useDossierUIStore } from "../stores/useDossierUIStore";
import { DossierCostTable } from "./DossierCostTable";
import { CostSummaryTable } from "./CostSummaryTable";
import { DossierRevenueTable } from "./DossierRevenueTable";
import { OperatorNotesCard } from "./OperatorNotesCard";
import { useDossierFinancials } from "../hooks/useDossierFinancials";
import DossierChangeRequests from "./DossierChangeRequests";
import { useDossierChangeRequests } from "@/hooks/dossiers";
import { useAuthStore } from "@/lib/stores/auth-store";
import { canEditDossierNote } from "@/lib/authorization-policy";

// Dynamic sub-tabs (SSR: false, on-demand chunk loading)
const DossierDocumentsTab = dynamic(
  () => import("@/components/documents/DossierDocumentsTab"),
  {
    ssr: false,
    loading: () => <Skeleton active paragraph={{ rows: 8 }} className="p-4" />,
  },
);

const DossierComments = dynamic(
  () => import("@/app/(main)/dossiers/components/DossierComments"),
  {
    ssr: false,
    loading: () => <Skeleton active paragraph={{ rows: 6 }} className="p-4" />,
  },
);

const DossierPaymentsTab = dynamic(
  () => import("./DossierPaymentsTab"),
  {
    ssr: false,
    loading: () => <Skeleton active paragraph={{ rows: 6 }} className="p-4" />,
  },
);

export interface DossierDetailTabsProps {
  estimate: any;
  estimateLoading?: boolean;
  dossierId: string;
  dossier?: any;
  isLocked?: boolean;
}

export function DossierDetailTabs({
  estimate,
  estimateLoading = false,
  dossierId,
  dossier,
  isLocked = false,
}: DossierDetailTabsProps) {
  const activeTab = useDossierUIStore((s) => s.activeTab);
  const focusSection = useDossierUIStore((s) => s.focusSection);
  const setActiveTab = useDossierUIStore((s) => s.setActiveTab);
  const clearFocusSection = useDossierUIStore((s) => s.clearFocusSection);
  const storeVisitedTabs = useDossierUIStore((s) => s.visitedTabs);
  const visitedTabs = useMemo(
    () => storeVisitedTabs || { overview: true },
    [storeVisitedTabs],
  );
  const revenueSectionRef = useRef<HTMLDivElement | null>(null);
  const costSectionRef = useRef<HTMLDivElement | null>(null);
  const screens = Grid.useBreakpoint();
  const isMobileViewport = screens.sm === false;

  const user = useAuthStore((state) => state.user);
  const isSales = useAuthStore((state) => state.isSales());
  const changeRequestsQuery = useDossierChangeRequests(dossierId);
  const openChangeRequestCount = (changeRequestsQuery.data?.data || []).filter(
    (request) => request.status === "OPEN",
  ).length;

  useEffect(() => {
    if (isSales && dossier?.status === "NEED_CHANGES" && openChangeRequestCount > 0) {
      setActiveTab("change-requests");
    }
  }, [dossier?.status, isSales, openChangeRequestCount, setActiveTab]);

  // Ensure current activeTab is recorded in visitedTabs
  useEffect(() => {
    if (activeTab && !visitedTabs[activeTab]) {
      useDossierUIStore.getState().markTabVisited(activeTab);
    }
  }, [activeTab, visitedTabs]);

  // Preserve legacy deep-link UX (?tab=cost or ?tab=revenue scrolls directly to the target section)
  useEffect(() => {
    if (activeTab !== "overview" || !focusSection || estimateLoading || !estimate) {
      return;
    }
    const element =
      focusSection === "cost"
        ? costSectionRef.current
        : revenueSectionRef.current;
    if (element && typeof element.scrollIntoView === "function") {
      element.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    clearFocusSection();
  }, [activeTab, focusSection, estimateLoading, estimate, clearFocusSection]);

  const businessLine =
    dossier?.businessLineName || dossier?.businessLine?.code?.split("_")[0];
  const marketType = dossier?.marketTypeName || dossier?.marketType?.name;

  const classificationTags =
    businessLine || marketType ? (
      <div className="flex flex-wrap items-center gap-1.5">
        {businessLine && (
          <Tag color="gold" className="m-0 font-medium">
            Mảng: {businessLine}
          </Tag>
        )}
        {marketType && (
          <Tag color="blue" className="m-0 font-medium">
            Loại hình: {marketType}
          </Tag>
        )}
      </div>
    ) : null;

  const tabBarExtraContent =
    classificationTags && !isMobileViewport ? (
      <div className="flex items-center gap-2 pb-1 pr-1">
        {classificationTags}
      </div>
    ) : undefined;

  // TICKET-55.1: Seam Consolidation - Nhận toàn bộ tính toán từ hook tập trung useDossierFinancials
  const { costSummaryRows } = useDossierFinancials(estimate);
  const currency = estimate?.currency || dossier?.currency || "VND";

  // Unified estimate & breakdown tab (eliminates duplicate Revenue/Cost tabs)
  const overviewContent = useMemo(() => {
    if (activeTab !== "overview") return null;
    if (estimateLoading) {
      return <Skeleton active paragraph={{ rows: 10 }} className="p-4" />;
    }

    const canEditNote = canEditDossierNote(user, dossier, isLocked);
    const hasOperatorNote = Boolean(
      estimate?.note || dossier?.note || dossier?.operatorUser || canEditNote,
    );

    const operatorNotesKey = `${dossier?.id || dossierId}-${estimate?.id || "none"}`;

    if (!estimate) {
      return (
        <div className="space-y-4">
          {hasOperatorNote && (
            <OperatorNotesCard
              key={operatorNotesKey}
              estimate={estimate}
              dossier={dossier}
              isLocked={isLocked}
            />
          )}
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Hồ sơ chưa có dữ liệu dự toán"
          />
        </div>
      );
    }

    return (
      <div className="space-y-5">
        {hasOperatorNote && (
          <OperatorNotesCard
            key={operatorNotesKey}
            estimate={estimate}
            dossier={dossier}
            isLocked={isLocked}
          />
        )}

        <div
          id="dossier-revenue-section"
          ref={revenueSectionRef}
          className="scroll-mt-24"
        >
          <DossierRevenueTable
            revenueLines={estimate?.revenueLines}
            dossier={dossier}
            currency={currency}
          />
        </div>

        <div
          id="dossier-cost-section"
          ref={costSectionRef}
          className="scroll-mt-24"
        >
          <DossierCostTable
            costLines={estimate?.costLines}
            currency={currency}
          />
        </div>

        <CostSummaryTable rows={costSummaryRows} currency={currency} />
      </div>
    );
  }, [activeTab, estimateLoading, estimate, dossier, dossierId, costSummaryRows, currency, isLocked, user]);

  const isPaymentsVisited = Boolean(
    visitedTabs.payments || activeTab === "payments",
  );
  const paymentsContent = useMemo(
    () =>
      isPaymentsVisited ? (
        <DossierPaymentsTab
          dossierId={dossierId}
          isLocked={isLocked}
          isActive={activeTab === "payments"}
          currency={currency}
        />
      ) : null,
    [isPaymentsVisited, dossierId, isLocked, activeTab, currency],
  );

  const isDocumentsVisited = Boolean(
    visitedTabs.documents || activeTab === "documents",
  );
  const documentsContent = useMemo(
    () =>
      isDocumentsVisited ? (
        <DossierDocumentsTab
          dossierId={dossierId}
          isLocked={isLocked}
          isActive={activeTab === "documents"}
        />
      ) : null,
    [isDocumentsVisited, dossierId, isLocked, activeTab],
  );

  const isDiscussionVisited = Boolean(
    visitedTabs.discussion || activeTab === "discussion",
  );
  const discussionContent = useMemo(
    () =>
      isDiscussionVisited ? (
        <DossierComments
          dossierId={dossierId}
          isLocked={isLocked}
          isActive={activeTab === "discussion"}
        />
      ) : null,
    [isDiscussionVisited, dossierId, isLocked, activeTab],
  );

  const tabItems = useMemo(
    () => [
      {
        key: "overview",
        label: "Dự toán & Chiết tính",
        children: overviewContent,
      },
      {
        key: "payments",
        label: "Thanh toán",
        children: paymentsContent,
      },
      {
        key: "documents",
        label: "Tài liệu",
        children: documentsContent,
      },
      {
        key: "discussion",
        label: "Trao đổi",
        children: discussionContent,
      },
      {
        key: "change-requests",
        label: (
          <span>
            Yêu cầu bổ sung
            {openChangeRequestCount > 0 && (
              <Tag color="orange" className="ml-2">
                {openChangeRequestCount}
              </Tag>
            )}
          </span>
        ),
        children: (
          <DossierChangeRequests dossierId={dossierId} isLocked={isLocked} />
        ),
      },
    ],
    [
      overviewContent,
      paymentsContent,
      documentsContent,
      discussionContent,
      openChangeRequestCount,
      dossierId,
      isLocked,
    ],
  );

  return (
    <Card className="ceo-card">
      {classificationTags && isMobileViewport && (
        <div className="mb-2">{classificationTags}</div>
      )}
      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        tabBarExtraContent={tabBarExtraContent}
        items={tabItems}
      />
    </Card>
  );
}

export default DossierDetailTabs;
