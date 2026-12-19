"use client";

import React, { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Button, Card, Empty, Skeleton, Tabs, Tag, Typography } from "antd";
import dayjs from "dayjs";
import { useDossierUIStore } from "../stores/useDossierUIStore";
import { DossierCostTable } from "./DossierCostTable";
import { CostSummaryTable } from "./CostSummaryTable";
import { DossierRevenueTable } from "./DossierRevenueTable";
import { OperatorNotesCard } from "./OperatorNotesCard";
import { useDossierFinancials } from "../hooks/useDossierFinancials";
import DossierChangeRequests from "./DossierChangeRequests";
import { useDossierChangeRequests } from "@/hooks/dossiers";
import { useAuthStore } from "@/lib/stores/auth-store";
import { money } from "../types";

const { Text } = Typography;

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
  const setActiveTab = useDossierUIStore((s) => s.setActiveTab);
  const storeVisitedTabs = useDossierUIStore((s) => s.visitedTabs);
  const visitedTabs = useMemo(
    () => storeVisitedTabs || { overview: true },
    [storeVisitedTabs],
  );
  const [showCostProfitDetails, setShowCostProfitDetails] = useState(true);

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
  React.useEffect(() => {
    if (activeTab && !visitedTabs[activeTab]) {
      useDossierUIStore.getState().markTabVisited(activeTab);
    }
  }, [activeTab, visitedTabs]);

  const businessLine =
    dossier?.businessLineName || dossier?.businessLine?.code?.split("_")[0];
  const marketType = dossier?.marketTypeName || dossier?.marketType?.name;

  const classificationTags =
    businessLine || marketType ? (
      <div className="flex items-center gap-2">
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

  const tabBarExtraContent = classificationTags ? (
    <div className="flex items-center gap-2.5 pb-1 pr-1">{classificationTags}</div>
  ) : undefined;

  // TICKET-55.1: Seam Consolidation - Nhận toàn bộ tính toán từ hook tập trung useDossierFinancials
  const { cost, profit, margin, costSummaryRows } =
    useDossierFinancials(estimate);
  const currency = estimate?.currency || dossier?.currency || "VND";

  // Sub-tab content memoization to eliminate duplicate table mounting and reduce CPU usage
  const overviewContent = useMemo(() => {
    if (activeTab !== "overview") return null;
    if (estimateLoading) {
      return <Skeleton active paragraph={{ rows: 10 }} className="p-4" />;
    }
    const opsAndLockCard = (
      <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <div className="text-[var(--color-text-muted)]">Điều hành phụ trách</div>
            <div className="mt-0.5 font-semibold text-[var(--color-text)]">
              {dossier?.operatorUser?.fullName || "Chưa phân công"}
            </div>
            {dossier?.operatorUser?.email && (
              <div className="text-[11px] text-[var(--color-text-soft)]">
                {dossier.operatorUser.email}
              </div>
            )}
          </div>

          <div>
            <div className="text-[var(--color-text-muted)]">Ngày khóa hồ sơ</div>
            <div className="mt-0.5 font-semibold text-[var(--color-text)]">
              {dossier?.lockedAt
                ? dayjs(dossier.lockedAt).format("DD/MM/YYYY")
                : "Chưa khóa"}
            </div>
            <div className="text-[11px] text-[var(--color-text-soft)]">
              Dùng làm mốc thời gian khi lọc báo cáo
            </div>
          </div>
        </div>
      </div>
    );

    if (!estimate) {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7">{opsAndLockCard}</div>
            <div className="lg:col-span-5">
              <OperatorNotesCard
                estimate={estimate}
                dossier={dossier}
                className="h-full"
              />
            </div>
          </div>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Hồ sơ chưa có dữ liệu dự toán"
          />
        </div>
      );
    }
    return (
      <div className="space-y-5">
        {/* Chi tiết điều hành, phân loại, khóa sổ & Chi phí/Lợi nhuận (chuyển từ phần đầu vào tab) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-4">
            <Card
              size="small"
              className="border border-slate-200 shadow-none"
              data-testid="dossier-cost-profit-summary-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div>
                  <Text strong className="text-xs uppercase tracking-wide text-slate-700">
                    Chi phí & Lợi nhuận dự toán
                  </Text>
                  <div className="text-[11px] text-slate-400">
                    Số liệu quy đổi chưa VAT theo dòng dự toán
                  </div>
                </div>
                <Button
                  type="link"
                  size="small"
                  className="p-0 h-auto text-xs font-semibold text-emerald-700"
                  onClick={() => setShowCostProfitDetails((prev) => !prev)}
                >
                  {showCostProfitDetails ? "Thu gọn" : "Mở rộng"}
                </Button>
              </div>

              {showCostProfitDetails && (
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <div className="text-slate-500">Chi phí</div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900">
                      {money(cost, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Lợi nhuận gộp</div>
                    <div className="mt-0.5 text-sm font-bold text-emerald-700">
                      {money(profit, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Tỷ suất lợi nhuận</div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900">
                      {margin}%
                    </div>
                  </div>
                </div>
              )}
            </Card>

            {opsAndLockCard}
          </div>

          <div className="lg:col-span-5">
            <OperatorNotesCard
              estimate={estimate}
              dossier={dossier}
              className="h-full"
            />
          </div>
        </div>

        <DossierRevenueTable
          revenueLines={estimate?.revenueLines}
          dossier={dossier}
          currency={currency}
        />
        <DossierCostTable costLines={estimate?.costLines} currency={currency} />
        <CostSummaryTable rows={costSummaryRows} currency={currency} />
      </div>
    );
  }, [
    activeTab,
    estimateLoading,
    estimate,
    dossier,
    costSummaryRows,
    currency,
    cost,
    profit,
    margin,
    showCostProfitDetails,
  ]);

  const revenueContent = useMemo(() => {
    if (activeTab !== "revenue") return null;
    if (estimateLoading) {
      return <Skeleton active paragraph={{ rows: 10 }} className="p-4" />;
    }
    if (!estimate) {
      return (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="Hồ sơ chưa có dữ liệu dự toán"
        />
      );
    }
    return (
      <div className="space-y-4">
        <DossierRevenueTable
          revenueLines={estimate?.revenueLines}
          dossier={dossier}
          currency={currency}
        />
      </div>
    );
  }, [activeTab, estimateLoading, estimate, dossier, currency]);

  const costContent = useMemo(() => {
    if (activeTab !== "cost") return null;
    if (estimateLoading) {
      return <Skeleton active paragraph={{ rows: 10 }} className="p-4" />;
    }
    if (!estimate) {
      return (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="Hồ sơ chưa có dữ liệu dự toán"
        />
      );
    }
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 text-xs">
          <div>
            <span className="text-slate-500">Tổng chi phí (Chưa VAT): </span>
            <strong className="text-slate-900">{money(cost, currency)}</strong>
          </div>
          <div>
            <span className="text-slate-500">Lợi nhuận gộp: </span>
            <strong className="text-emerald-700">{money(profit, currency)}</strong>
          </div>
          <div>
            <span className="text-slate-500">Tỷ suất lợi nhuận: </span>
            <strong className="text-slate-900">{margin}%</strong>
          </div>
        </div>
        <DossierCostTable costLines={estimate?.costLines} currency={currency} />
        <CostSummaryTable rows={costSummaryRows} currency={currency} />
      </div>
    );
  }, [activeTab, estimateLoading, estimate, costSummaryRows, currency, cost, profit, margin]);

  const isDocumentsVisited = Boolean(visitedTabs.documents || activeTab === "documents");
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

  const isDiscussionVisited = Boolean(visitedTabs.discussion || activeTab === "discussion");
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

  const isPaymentsVisited = Boolean(visitedTabs.payments || activeTab === "payments");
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

  const tabItems = useMemo(
    () => [
      {
        key: "overview",
        label: "Thông tin chung",
        children: overviewContent,
      },
      {
        key: "revenue",
        label: "Doanh thu",
        children: revenueContent,
      },
      {
        key: "cost",
        label: "Chi phí",
        children: costContent,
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
          <DossierChangeRequests
            dossierId={dossierId}
            isLocked={isLocked}
          />
        ),
      },
      {
        key: "payments",
        label: "Thanh toán",
        children: paymentsContent,
      },
    ],
    [
      overviewContent,
      revenueContent,
      costContent,
      documentsContent,
      discussionContent,
      paymentsContent,
      openChangeRequestCount,
      dossierId,
      isLocked,
    ],
  );

  return (
    <Card className="ceo-card">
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
