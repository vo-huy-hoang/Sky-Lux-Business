'use client';

import React from 'react';
import Link from 'next/link';
import { Button, Card, Segmented, Skeleton, Space, Tag } from 'antd';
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
    handleSearchChange,
    handleDepartureDateChange,
    handleStatusChange,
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
      className={`dossier-directory-page space-y-5 ${
        isOperator ? 'op-page op-dossiers-page' : ''
      }`}
      suppressHydrationWarning
    >
      <div className="flex flex-wrap justify-end gap-2" suppressHydrationWarning>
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

      <DossierFilterToolbar
        isOperator={isOperator}
        search={search}
        departureDates={departureDates}
        status={status}
        salesUserId={salesUserId}
        salesUserName={data?.data?.[0]?.salesUser?.fullName}
        onSearchChange={handleSearchChange}
        onDepartureDateChange={handleDepartureDateChange}
        onStatusChange={handleStatusChange}
        onReset={handleResetFilters}
        onClearSalesFilter={handleClearSalesFilter}
      />

      <DossierListKpiBar
        summary={summary}
        isLoading={isLoading}
        isOperator={isOperator}
      />

      <Card className={isOperator ? 'op-card op-dossier-table' : 'skylux-card'}>
        <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 mb-4 pb-3 border-b border-slate-100">
          <div className="max-w-full overflow-x-auto pb-0.5">
            <Segmented
              aria-label="Chuyển danh sách hồ sơ"
              value={activeTab}
              onChange={(val) => setActiveTab(val as 'active' | 'archived')}
              options={[
                {
                  label: (
                    <Space size={6} className="px-2 sm:px-3 py-1">
                      <FolderOpenOutlined className="text-emerald-700" />
                      <span className="font-semibold">Hồ sơ hoạt động</span>
                      <Tag className="ml-1 border-0 bg-emerald-50 text-emerald-800 font-bold rounded-full px-2 py-0.5">
                        {activeTotal}
                      </Tag>
                    </Space>
                  ),
                  value: 'active',
                },
                {
                  label: (
                    <Space size={6} className="px-2 sm:px-3 py-1">
                      <DeleteOutlined className="text-rose-600" />
                      <span className="font-semibold">
                        Thùng rác / Đã lưu trữ
                      </span>
                      <Tag
                        className={`ml-1 border-0 font-bold rounded-full px-2 py-0.5 ${
                          archivedTotal > 0
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {archivedCountLabel}
                      </Tag>
                    </Space>
                  ),
                  value: 'archived',
                },
              ]}
            />
          </div>

          {activeTab === 'archived' && (
            <div className="text-xs text-slate-500 italic">
              {isCeoAdmin
                ? 'Ban Giám đốc có quyền Khôi phục hoặc Xóa vĩnh viễn'
                : isOperator
                  ? 'Điều hành có quyền Khôi phục hồ sơ'
                  : 'Chỉ hiển thị hồ sơ đã xóa do bạn tạo hoặc phụ trách'}
            </div>
          )}
        </div>

        {activeTab === 'active' ? (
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
        ) : (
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
