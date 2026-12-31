'use client';

import React from 'react';
import Link from 'next/link';
import { Button, Card, Skeleton } from 'antd';
import {
  DeleteOutlined,
  FileExcelOutlined,
  FolderOpenOutlined,
} from '@ant-design/icons';
import { DossierDangerDeleteModal } from '@/components/dossiers/DossierDangerDeleteModal';
import { DossierPurgeModal } from '@/components/dossiers/DossierPurgeModal';
import { SalesReportButton } from '@/components/dossiers/SalesReportButton';
import {
  DossierActiveTable,
  DossierArchivedTable,
  DossierFilterToolbar,
  DossierListKpiBar,
  useDossiersListController,
} from '@/components/dossiers/list';

function DossiersContent() {
  const {
    salesUserId,
    isCeoAdmin,
    isOperator,
    isSales,
    currentUser,
    hasPermission,
    hasRole,
    activeTab,
    setActiveTab,
    search,
    departureDates,
    status,
    activeKpiBucket,
    activeFilterCount,
    handleSearchChange,
    handleDepartureDateChange,
    handleStatusChange,
    handleKpiBucketSelect,
    handleResetFilters,
    handleClearSalesFilter,
    page,
    setPage,
    pageSize,
    setPageSize,
    archivedPage,
    setArchivedPage,
    archivedPageSize,
    setArchivedPageSize,
    data,
    isLoading,
    archivedData,
    isArchivedLoading,
    summary,
    deletingId,
    restoringId,
    purgingId,
    dangerModalDossier,
    setDangerModalDossier,
    purgeModalDossier,
    setPurgeModalDossier,
    handleDelete,
    handleRestore,
    handlePurge,
  } = useDossiersListController();

  const activeTotal = data?.meta?.total ?? 0;
  const archivedTotal = archivedData?.meta?.total ?? 0;
  const archivedCountLabel =
    isArchivedLoading && !archivedData ? '…' : archivedTotal;

  return (
    <div
      className={`dossier-directory-page space-y-4 ${
        isOperator ? 'op-page op-dossiers-page' : ''
      }`}
      suppressHydrationWarning
    >
      {/* 1. Tổng quan KPI (trên cùng theo chuẩn CRM, bấm trực tiếp để lọc nhanh) */}
      <DossierListKpiBar
        summary={summary}
        isLoading={isLoading && !data}
        isOperator={isOperator}
        activeBucket={activeKpiBucket}
        onSelectBucket={handleKpiBucketSelect}
      />

      {/* 2. Khối danh sách hợp nhất: Tab + CTA + Bộ lọc + Bảng dữ liệu */}
      <Card className={isOperator ? 'op-card op-dossier-table' : 'skylux-card'}>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:border-b sm:border-slate-200/80">
          <div
            role="tablist"
            aria-label="Chuyển danh sách hồ sơ"
            className="flex items-center gap-6 border-b border-slate-200/80 sm:border-b-0"
          >
            <button
              id="dossier-tab-active"
              type="button"
              role="tab"
              aria-selected={activeTab === 'active'}
              aria-controls="dossier-panel-active"
              onClick={() => setActiveTab('active')}
              className={`-mb-px inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-2 border-b-2 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${
                activeTab === 'active'
                  ? 'border-emerald-700 text-emerald-800'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <FolderOpenOutlined aria-hidden="true" />
              <span>Hồ sơ hoạt động</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                  activeTab === 'active'
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {activeTotal}
              </span>
            </button>

            <button
              id="dossier-tab-archived"
              type="button"
              role="tab"
              aria-selected={activeTab === 'archived'}
              aria-controls="dossier-panel-archived"
              onClick={() => setActiveTab('archived')}
              className={`-mb-px inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-2 border-b-2 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 ${
                activeTab === 'archived'
                  ? 'border-rose-600 text-rose-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <DeleteOutlined aria-hidden="true" />
              <span>Thùng rác</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                  activeTab === 'archived'
                    ? 'bg-rose-50 text-rose-700'
                    : archivedTotal > 0
                      ? 'bg-rose-50/80 text-rose-600'
                      : 'bg-slate-100 text-slate-500'
                }`}
              >
                {archivedCountLabel}
              </span>
            </button>
          </div>

          <div
            className="flex flex-wrap items-center gap-2 sm:pb-2"
            suppressHydrationWarning
          >
            {isSales && !isCeoAdmin && !isOperator && <SalesReportButton />}
            <Link href="/imports">
              <Button
                icon={<FileExcelOutlined />}
                className="skylux-primary-button"
                suppressHydrationWarning
              >
                {isCeoAdmin || isOperator
                  ? 'Kiểm tra dữ liệu Excel'
                  : '+ Tạo Tour mới từ Excel'}
              </Button>
            </Link>
          </div>
        </div>

        {/* Thanh tìm kiếm & lọc tích hợp ngay đầu bảng */}
        <DossierFilterToolbar
          embedded
          isOperator={isOperator}
          search={search}
          departureDates={departureDates}
          status={status}
          salesUserId={salesUserId}
          salesUserName={data?.data?.[0]?.salesUser?.fullName}
          activeFilterCount={activeFilterCount}
          onSearchChange={handleSearchChange}
          onDepartureDateChange={handleDepartureDateChange}
          onStatusChange={handleStatusChange}
          onReset={handleResetFilters}
          onClearSalesFilter={handleClearSalesFilter}
        />

        {activeTab === 'archived' && (
          <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
            {isCeoAdmin
              ? 'Ban Giám đốc có quyền Khôi phục hoặc Xóa vĩnh viễn hồ sơ trong thùng rác.'
              : isOperator
                ? 'Điều hành có quyền Khôi phục hồ sơ về danh sách hoạt động.'
                : 'Chỉ hiển thị hồ sơ đã xóa do bạn tạo hoặc phụ trách.'}
          </div>
        )}

        {activeTab === 'active' ? (
          <div
            id="dossier-panel-active"
            role="tabpanel"
            aria-labelledby="dossier-tab-active"
          >
            <DossierActiveTable
              dossiers={data?.data ?? []}
              total={data?.meta?.total ?? 0}
              page={page}
              pageSize={pageSize}
              isLoading={isLoading}
              isOperator={isOperator}
              isSales={isSales && !isCeoAdmin}
              deletingId={deletingId}
              currentUser={currentUser}
              hasPermission={hasPermission}
              hasRole={hasRole}
              onPageChange={(nextPage, nextPageSize) => {
                setPage(nextPage);
                setPageSize(nextPageSize);
              }}
              onDelete={handleDelete}
              onOpenDangerModal={setDangerModalDossier}
            />
          </div>
        ) : (
          <div
            id="dossier-panel-archived"
            role="tabpanel"
            aria-labelledby="dossier-tab-archived"
          >
            <DossierArchivedTable
              dossiers={archivedData?.data || []}
              total={archivedTotal}
              page={archivedPage}
              pageSize={archivedPageSize}
              isLoading={isArchivedLoading}
              isOperator={isOperator}
              restoringId={restoringId}
              purgingId={purgingId}
              currentUser={currentUser}
              hasPermission={hasPermission}
              hasRole={hasRole}
              onPageChange={(nextPage, nextPageSize) => {
                setArchivedPage(nextPage);
                setArchivedPageSize(nextPageSize);
              }}
              onRestore={handleRestore}
              onOpenPurgeModal={setPurgeModalDossier}
            />
          </div>
        )}
      </Card>

      <DossierDangerDeleteModal
        open={Boolean(dangerModalDossier)}
        dossier={dangerModalDossier}
        onClose={() => setDangerModalDossier(null)}
        isLoading={deletingId === dangerModalDossier?.id}
        onConfirm={async (reason) => {
          if (!dangerModalDossier) return;
          const success = await handleDelete(dangerModalDossier, reason);
          if (success) {
            setDangerModalDossier(null);
          }
        }}
      />

      <DossierPurgeModal
        open={Boolean(purgeModalDossier)}
        dossier={purgeModalDossier}
        onClose={() => setPurgeModalDossier(null)}
        isLoading={purgingId === purgeModalDossier?.id}
        onConfirm={handlePurge}
      />
    </div>
  );
}

export default function DossiersPage() {
  return (
    <React.Suspense
      fallback={
        <div className="p-6">
          <Skeleton active />
        </div>
      }
    >
      <DossiersContent />
    </React.Suspense>
  );
}
