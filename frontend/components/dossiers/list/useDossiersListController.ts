'use client';

import { useCallback, useMemo, useState } from 'react';
import { App } from 'antd';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  useArchivedDossiersList,
  useDeleteDossier,
  useDossiersList,
  usePurgeDossier,
  useRestoreDossier,
} from '@/hooks/dossiers';
import { useDebounce } from '@/hooks/use-debounce';
import { useAuthStore } from '@/lib/stores/auth-store';
import { DossierItem } from '@/types/dossier';
import { getDisplayCode } from '@/lib/display-code';

export interface DossierListSummary {
  total: number;
  waiting: number;
  approved: number;
  needsChanges: number;
}

export type DossierKpiBucket = 'total' | 'waiting' | 'needsChanges' | 'approved';

export const DOSSIER_KPI_STATUS_GROUPS: Record<
  Exclude<DossierKpiBucket, 'total'>,
  string[]
> = {
  waiting: ['DRAFT', 'SUBMITTED', 'RESUBMITTED', 'IN_REVIEW', 'EDITING'],
  needsChanges: ['NEED_CHANGES'],
  approved: ['APPROVED', 'COMPLETED', 'LOCKED'],
};

export function useDossiersListController() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const salesUserId = searchParams.get('salesUserId') || undefined;
  const statusParam = searchParams.get('status') || undefined;
  const priorityParam = searchParams.get('priority') || undefined;

  const { message: notify } = App.useApp();

  const isExecutiveAdmin = useAuthStore((state) => state.isExecutiveAdmin);
  const isOperatorFn = useAuthStore((state) => state.isOperator);
  const isSalesFn = useAuthStore((state) => state.isSales);
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const hasRole = useAuthStore((state) => state.hasRole);
  const currentUser = useAuthStore((state) => state.user);

  const isCeoAdmin =
    typeof isExecutiveAdmin === 'function' ? isExecutiveAdmin() : false;
  const isOperator =
    typeof isOperatorFn === 'function' ? isOperatorFn() : false;
  const isSales = typeof isSalesFn === 'function' ? isSalesFn() : false;

  const { mutateAsync: deleteDossierMutation } = useDeleteDossier();
  const { mutateAsync: restoreDossierMutation } = useRestoreDossier();
  const { mutateAsync: purgeDossierMutation } = usePurgeDossier();

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [purgingId, setPurgingId] = useState<string | null>(null);
  const [dangerModalDossier, setDangerModalDossier] =
    useState<DossierItem | null>(null);
  const [purgeModalDossier, setPurgeModalDossier] =
    useState<DossierItem | null>(null);

  const [activeTab, setActiveTab] = useState<'active' | 'archived'>('active');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [archivedPage, setArchivedPage] = useState(1);
  const [archivedPageSize, setArchivedPageSize] = useState(10);

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 350);
  const [departureDates, setDepartureDates] = useState<[string, string] | undefined>();

  const [kpiBucketOverride, setKpiBucketOverride] = useState<{
    forParam: string | undefined;
    value: Exclude<DossierKpiBucket, 'total'> | null;
  } | null>(null);
  const kpiBucket =
    kpiBucketOverride && kpiBucketOverride.forParam === statusParam
      ? kpiBucketOverride.value
      : null;

  const [statusOverride, setStatusOverride] = useState<{
    forParam: string | undefined;
    value: string | undefined;
  } | null>(null);
  const status =
    statusOverride && statusOverride.forParam === statusParam
      ? statusOverride.value
      : statusParam;

  const [priorityOverride, setPriorityOverride] = useState<{
    forParam: string | undefined;
    value: string | undefined;
  } | null>(null);
  const priority =
    priorityOverride && priorityOverride.forParam === priorityParam
      ? priorityOverride.value
      : priorityParam;

  const activeKpiBucket: DossierKpiBucket | undefined =
    activeTab === 'archived'
      ? undefined
      : kpiBucket
        ? kpiBucket
        : status === 'NEED_CHANGES'
          ? 'needsChanges'
          : !status && !priority
            ? 'total'
            : undefined;

  const activeStatuses = kpiBucket
    ? DOSSIER_KPI_STATUS_GROUPS[kpiBucket]
    : undefined;

  const { data, isLoading, refetch } = useDossiersList({
    page,
    limit: pageSize,
    search: debouncedSearch || undefined,
    departureDateFrom: departureDates?.[0],
    departureDateTo: departureDates?.[1],
    status: activeStatuses ? undefined : status || undefined,
    statuses: activeStatuses,
    priority: priority || undefined,
    salesUserId: salesUserId || undefined,
  });

  const {
    data: archivedData,
    isLoading: isArchivedLoading,
    refetch: refetchArchived,
  } = useArchivedDossiersList(
    {
      // The inactive tab only needs the total for its badge.
      // Note: /dossiers/archived DTO only supports single `status`, never `statuses`.
      page: activeTab === 'archived' ? archivedPage : 1,
      limit: activeTab === 'archived' ? archivedPageSize : 1,
      search: debouncedSearch || undefined,
      departureDateFrom: departureDates?.[0],
      departureDateTo: departureDates?.[1],
      status: activeStatuses ? undefined : status || undefined,
      salesUserId: salesUserId || undefined,
    },
  );

  const serverSummary = data?.meta?.summary;
  const summary: DossierListSummary = useMemo(() => {
    if (serverSummary) {
      return serverSummary;
    }
    const items = data?.data ?? [];
    return {
      total: data?.meta?.total ?? 0,
      waiting: items.filter((item: DossierItem) =>
        DOSSIER_KPI_STATUS_GROUPS.waiting.includes(item.status),
      ).length,
      approved: items.filter((item: DossierItem) =>
        DOSSIER_KPI_STATUS_GROUPS.approved.includes(item.status),
      ).length,
      needsChanges: items.filter(
        (item: DossierItem) => item.status === 'NEED_CHANGES',
      ).length,
    };
  }, [serverSummary, data]);

  const handleDelete = useCallback(
    async (record: DossierItem, customReason?: string) => {
      try {
        setDeletingId(record.id);
        await deleteDossierMutation({
          id: record.id,
          reason: customReason || 'Xóa từ danh sách hồ sơ',
        });
        notify.success('Đã xóa hồ sơ thành công');
        if (activeTab === 'archived') {
          refetchArchived();
        }
        return true;
      } catch (err: any) {
        notify.error(
          err?.response?.data?.message ||
            err?.message ||
            'Có lỗi xảy ra khi xóa hồ sơ',
        );
        return false;
      } finally {
        setDeletingId(null);
      }
    },
    [deleteDossierMutation, notify, activeTab, refetchArchived],
  );

  const handleRestore = useCallback(
    async (record: DossierItem) => {
      try {
        setRestoringId(record.id);
        await restoreDossierMutation(record.id);
        notify.success(`Đã khôi phục hồ sơ [${getDisplayCode(record)}] thành công`);
        refetch();
        if (activeTab === 'archived') {
          refetchArchived();
        }
        return true;
      } catch (err: any) {
        notify.error(
          err?.response?.data?.message ||
            err?.message ||
            'Có lỗi xảy ra khi khôi phục hồ sơ',
        );
        return false;
      } finally {
        setRestoringId(null);
      }
    },
    [restoreDossierMutation, notify, refetch, activeTab, refetchArchived],
  );

  const handlePurge = useCallback(async () => {
    if (!purgeModalDossier) return;
    try {
      setPurgingId(purgeModalDossier.id);
      await purgeDossierMutation(purgeModalDossier.id);
      notify.success(`Đã xóa vĩnh viễn hồ sơ [${getDisplayCode(purgeModalDossier)}]`);
      setPurgeModalDossier(null);
      refetchArchived();
    } catch (err: any) {
      notify.error(
        err?.response?.data?.message ||
          err?.message ||
          'Có lỗi xảy ra khi xóa vĩnh viễn hồ sơ',
      );
    } finally {
      setPurgingId(null);
    }
  }, [purgeModalDossier, purgeDossierMutation, notify, refetchArchived]);

  const handleSearchChange = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
    setArchivedPage(1);
  }, []);

  const handleDepartureDateChange = useCallback(
    (value?: [string, string]) => {
      setDepartureDates(value);
      setPage(1);
      setArchivedPage(1);
    },
    [],
  );

  const handleStatusChange = useCallback(
    (value: string | undefined) => {
      setKpiBucketOverride({ forParam: statusParam, value: null });
      setStatusOverride({
        forParam: statusParam,
        value: value || undefined,
      });
      setPage(1);
      setArchivedPage(1);
    },
    [statusParam],
  );

  const handleKpiBucketSelect = useCallback(
    (bucket: DossierKpiBucket) => {
      setActiveTab('active');
      setPage(1);
      if (bucket === 'total') {
        setKpiBucketOverride({ forParam: statusParam, value: null });
        setStatusOverride({ forParam: statusParam, value: undefined });
        setPriorityOverride({ forParam: priorityParam, value: undefined });
        return;
      }
      // Toggle off when clicking the already-active KPI bucket
      const isAlreadySelected =
        kpiBucket === bucket ||
        (!kpiBucket && bucket === 'needsChanges' && status === 'NEED_CHANGES');
      if (isAlreadySelected) {
        setKpiBucketOverride({ forParam: statusParam, value: null });
        setStatusOverride({ forParam: statusParam, value: undefined });
        return;
      }
      if (bucket === 'needsChanges') {
        // Keep Status dropdown and KPI card 100% synchronized for NEED_CHANGES
        setKpiBucketOverride({ forParam: statusParam, value: null });
        setStatusOverride({ forParam: statusParam, value: 'NEED_CHANGES' });
        return;
      }
      setKpiBucketOverride({ forParam: statusParam, value: bucket });
      setStatusOverride({ forParam: statusParam, value: undefined });
    },
    [kpiBucket, status, statusParam, priorityParam],
  );

  const handlePriorityChange = useCallback(
    (value: string | undefined) => {
      setPriorityOverride({
        forParam: priorityParam,
        value: value || undefined,
      });
      setPage(1);
    },
    [priorityParam],
  );

  const handleResetFilters = useCallback(() => {
    setSearch('');
    setDepartureDates(undefined);
    setKpiBucketOverride({ forParam: statusParam, value: null });
    setStatusOverride({ forParam: statusParam, value: undefined });
    setPriorityOverride({ forParam: priorityParam, value: undefined });
    setPage(1);
    setArchivedPage(1);
    router.push('/dossiers');
    refetch();
    if (activeTab === 'archived') {
      refetchArchived();
    }
  }, [statusParam, priorityParam, router, refetch, activeTab, refetchArchived]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (search.trim()) count += 1;
    if (departureDates) count += 1;
    if (status || kpiBucket) count += 1;
    if (priority) count += 1;
    if (salesUserId) count += 1;
    return count;
  }, [search, departureDates, status, kpiBucket, priority, salesUserId]);

  const handleClearSalesFilter = useCallback(() => {
    setPage(1);
    router.push('/dossiers');
  }, [router]);

  return {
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
    kpiBucket,
    activeKpiBucket,
    activeFilterCount,
    priority,
    handleSearchChange,
    handleDepartureDateChange,
    handleStatusChange,
    handleKpiBucketSelect,
    handlePriorityChange,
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
  };
}
