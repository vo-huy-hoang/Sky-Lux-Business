'use client';

import { useEffect, useRef, useState } from 'react';
import { App } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { importsService } from '@/services/imports.service';
import { ImportRow, ImportSession } from '@/types/import';
import { queryKeys } from '@/lib/query-keys';
import { useImportWizardStore } from '@/lib/stores/import-wizard-store';

function getHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const err = error as Record<string, any>;
  return err?.response?.status ?? err?.status ?? err?.statusCode;
}

function shouldRetrySessionQuery(failureCount: number, error: unknown): boolean {
  const status = getHttpStatus(error);
  if (status === 404 || status === 403 || status === 401) {
    return false;
  }
  return failureCount < 2;
}

export interface UpdateImportRowStagingVariables {
  sessionId: string;
  rowId: string;
  rawData: Record<string, unknown>;
  successMessage?: string;
  errorMessage?: string;
}

export function useImportStagingMutation() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ sessionId, rowId, rawData }: UpdateImportRowStagingVariables) =>
      importsService.updateRowStaging(sessionId, rowId, { rawData }),
    onSuccess: async (_data, variables) => {
      if (variables.successMessage) {
        message?.success?.(variables.successMessage);
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.imports.all });
    },
    onError: (err: any, variables) => {
      if (variables.errorMessage) {
        message?.error?.(err?.message || variables.errorMessage);
      }
    },
  });
}

export function useImportFlow() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();

  const currentSessionId = useImportWizardStore((state) => state.currentSessionId);
  const setCurrentSessionId = useImportWizardStore((state) => state.setCurrentSessionId);
  const confirmedResult = useImportWizardStore((state) => state.confirmedResult);
  const setConfirmedResult = useImportWizardStore((state) => state.setConfirmedResult);
  const resetWizardSession = useImportWizardStore((state) => state.resetSession);
  const activeTab = useImportWizardStore((state) => state.activeFilterTab);
  const setActiveTab = useImportWizardStore((state) => state.setActiveFilterTab);
  const page = useImportWizardStore((state) => state.page);
  const setPage = useImportWizardStore((state) => state.setPage);
  const pageSize = useImportWizardStore((state) => state.pageSize);
  const setPageSize = useImportWizardStore((state) => state.setPageSize);

  const [editingRow, setEditingRow] = useState<ImportRow | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const syncedUrlSessionIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlSessionId = new URLSearchParams(window.location.search).get('sessionId');
    if (urlSessionId && syncedUrlSessionIdRef.current !== urlSessionId) {
      syncedUrlSessionIdRef.current = urlSessionId;
      if (currentSessionId !== urlSessionId) {
        setCurrentSessionId(urlSessionId);
      }
    }
  }, [currentSessionId, setCurrentSessionId]);

  // 1. Session Query with conditional 2000ms polling
  const {
    data: session,
    isLoading: isLoadingSession,
    isError: isSessionError,
    error: sessionError,
    refetch: refetchSession,
  } = useQuery<ImportSession>({
    queryKey: queryKeys.imports.session(currentSessionId || undefined),
    queryFn: ({ signal }) => importsService.getSession(currentSessionId!, { signal }),
    enabled: !!currentSessionId,
    refetchOnMount: 'always',
    retry: shouldRetrySessionQuery,
    refetchInterval: (query) => {
      if (query.state.status === 'error') return false;
      const data = query.state.data;
      if (data?.status === 'PROCESSING' || data?.status === 'UPLOADED') return 2000;
      return false;
    },
  });

  // 2. Preview Rows Query
  const {
    data: previewData,
    isLoading: isLoadingPreview,
    isError: isPreviewError,
    error: previewError,
    refetch: refetchPreview,
  } = useQuery({
    queryKey: queryKeys.imports.preview(currentSessionId || undefined, { activeTab, page, pageSize }),
    queryFn: ({ signal }) =>
      importsService.getPreview(
        currentSessionId!,
        {
          page,
          limit: pageSize,
          status: activeTab === 'ALL' ? undefined : activeTab,
        },
        { signal },
      ),
    enabled: !!currentSessionId && !isSessionError,
    retry: shouldRetrySessionQuery,
  });

  // 3. Errors Query
  const { data: errorsData } = useQuery({
    queryKey: queryKeys.imports.errors(currentSessionId || undefined),
    queryFn: ({ signal }) => importsService.getErrors(currentSessionId!, { page: 1, limit: 100 }, { signal }),
    enabled: !!currentSessionId && !isSessionError && !isPreviewError && (session?.errorRows || 0) > 0,
    retry: shouldRetrySessionQuery,
  });

  // Automatically invalidate & refetch preview/error queries when async validation transitions
  // out of PROCESSING / UPLOADED to READY_FOR_REVIEW or another settled state.
  const prevSessionStateRef = useRef<{ sessionId: string | null; status?: string }>({
    sessionId: null,
    status: undefined,
  });

  useEffect(() => {
    const prev = prevSessionStateRef.current;
    const nextStatus = session?.status;

    if (
      currentSessionId &&
      prev.sessionId === currentSessionId &&
      (prev.status === 'PROCESSING' || prev.status === 'UPLOADED') &&
      nextStatus &&
      nextStatus !== 'PROCESSING' &&
      nextStatus !== 'UPLOADED'
    ) {
      queryClient.invalidateQueries({ queryKey: queryKeys.imports.all });
    }

    prevSessionStateRef.current = {
      sessionId: currentSessionId,
      status: nextStatus,
    };
  }, [currentSessionId, session?.status, queryClient]);

  const clearSessionIdFromUrl = () => {
    syncedUrlSessionIdRef.current = null;
    if (typeof window !== 'undefined' && window.location.search) {
      const url = new URL(window.location.href);
      if (url.searchParams.has('sessionId')) {
        url.searchParams.delete('sessionId');
        const nextUrl = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState(window.history.state, '', nextUrl);
      }
    }
  };

  // 4. Mutations
  const uploadMutation = useMutation({
    mutationFn: (file: File) => importsService.upload(file, 'ESTIMATE'),
    onSuccess: (data) => {
      message.success('Tải lên tệp Excel thành công, đang kiểm duyệt dữ liệu...');
      clearSessionIdFromUrl();
      setCurrentSessionId(data.id);
      setPage(1);
      setActiveTab('ALL');
    },
    onError: (err: any) => {
      const serverMsg = err?.response?.data?.message;
      let errorMsg = serverMsg || err?.message || 'Tải lên tệp thất bại';
      if (typeof serverMsg === 'string' && serverMsg.includes('Missing required permissions')) {
        errorMsg = 'Phiên làm việc chưa cập nhật quyền mới. Vui lòng đăng xuất và đăng nhập lại!';
      }
      message.error(errorMsg);
    },
  });

  const validateMutation = useMutation({
    mutationFn: () => importsService.validateSession(currentSessionId!),
    onSuccess: () => {
      message.info('Đang chạy lại tiến trình kiểm duyệt...');
      refetchSession();
      refetchPreview();
    },
    onError: (err: any) => {
      message.error(err?.message || 'Không thể kích hoạt kiểm duyệt');
    },
  });

  const confirmMutation = useMutation({
    mutationFn: () => importsService.confirm(currentSessionId!),
    onSuccess: async (res) => {
      setConfirmedResult(res);
      const importedRowsCount = res.importedRowsCount ?? session?.validRows ?? 0;

      // Show the result immediately after the API confirms the transaction.
      // The session status is refetched below so the success result card is
      // rendered instead of leaving the user on the preview screen.
      const successMessage = res.sentToOperations
        ? `Import thành công! Đã lưu và gửi ${importedRowsCount} hồ sơ đến Điều hành.`
        : res.underReview
          ? `Import thành công! Đã lưu ${importedRowsCount} hồ sơ và chuyển sang Đang xem xét.`
          : `Import thành công! Đã lưu ${importedRowsCount} hồ sơ vào hệ thống.`;

      message.success({
        content: successMessage,
        duration: 5,
      });

      await queryClient.invalidateQueries({
        queryKey: queryKeys.imports.all,
      });
      await refetchSession();
      await queryClient.invalidateQueries({ queryKey: queryKeys.dossiers.all });
      await queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
    },
    onError: (err: any) => {
      message.error(err?.message || 'Xác nhận nhập dữ liệu thất bại');
    },
  });

  const handleDownloadSample = async () => {
    try {
      const XLSX = await import('xlsx');
      const headers = [
        [
          'Mã hồ sơ',
          'Tên hồ sơ',
          'Mã khách hàng',
          'Tên khách hàng',
          'Số điện thoại',
          'Email',
          'Ngày sinh nhật',
          'Tuyến đường',
          'Ngày bắt đầu',
          'Ngày kết thúc',
          'Mức độ ưu tiên',
        ],
      ];

      const ws = XLSX.utils.aoa_to_sheet(headers);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Mau_Import_Ho_So');
      XLSX.writeFile(wb, 'SkyLux_Mau_Import_Du_Toan.xlsx');
    } catch {
      message.error('Không thể tạo tệp tin mẫu Excel');
    }
  };

  const handleRowEdit = (record: ImportRow) => {
    setEditingRow(record);
    setIsEditModalOpen(true);
  };

  const resetSession = () => {
    const sessionIdToReset = currentSessionId;
    clearSessionIdFromUrl();
    resetWizardSession();

    if (!sessionIdToReset) return;

    // Remove the current session's cached session, preview, and error data so
    // a later upload cannot briefly show data from the previous file.
    queryClient.removeQueries({
      predicate: (query) => {
        const [scope, resource, params] = query.queryKey;
        if (scope !== 'imports') return false;

        if (resource === 'errors') {
          return params === sessionIdToReset;
        }

        if (resource === 'session') {
          return params === sessionIdToReset;
        }

        if (resource === 'preview') {
          return params === sessionIdToReset;
        }

        if (resource === 'sessions' && params && typeof params === 'object') {
          return Object.values(params as Record<string, unknown>).includes(sessionIdToReset);
        }

        return false;
      },
    });
  };

  const updateRowStagingMutation = useImportStagingMutation();

  const updateRowStaging = async (
    rowId: string,
    rawData: Record<string, unknown>,
    options?: { successMessage?: string; errorMessage?: string },
  ) => {
    if (!currentSessionId) return undefined;
    return updateRowStagingMutation.mutateAsync({
      sessionId: currentSessionId,
      rowId,
      rawData,
      successMessage: options?.successMessage,
      errorMessage: options?.errorMessage,
    });
  };

  const activeQueryError = sessionError ?? previewError ?? null;
  const hasSessionLoadError = Boolean(
    currentSessionId && (isSessionError || isPreviewError),
  );
  const sessionErrorStatus = getHttpStatus(activeQueryError);
  const isSessionNotFoundOrForbidden =
    hasSessionLoadError &&
    (sessionErrorStatus === 404 || sessionErrorStatus === 403);
  const sessionLoadErrorMessage = hasSessionLoadError
    ? isSessionNotFoundOrForbidden
      ? 'Không tìm thấy phiên import hoặc bạn không có quyền truy cập'
      : 'Không thể tải thông tin phiên import. Vui lòng thử lại hoặc tải lên tệp mới.'
    : null;

  const canConfirm =
    !hasSessionLoadError &&
    session?.status !== 'CONFIRMED' &&
    (session?.errorRows || 0) === 0 &&
    (session?.validRows || 0) > 0;

  return {
    currentSessionId,
    setCurrentSessionId,
    resetSession,
    activeTab,
    setActiveTab,
    page,
    setPage,
    pageSize,
    setPageSize,
    session,
    isLoadingSession,
    isSessionError,
    sessionError,
    refetchSession,
    previewData,
    isLoadingPreview,
    isPreviewError,
    previewError,
    refetchPreview,
    hasSessionLoadError,
    isSessionNotFoundOrForbidden,
    sessionLoadErrorMessage,
    errorsData,
    uploadMutation,
    validateMutation,
    confirmMutation,
    updateRowStaging,
    isUpdatingRowStaging: updateRowStagingMutation.isPending,
    confirmedResult,
    editingRow,
    setEditingRow,
    isEditModalOpen,
    setIsEditModalOpen,
    handleDownloadSample,
    handleRowEdit,
    canConfirm,
  };
}
