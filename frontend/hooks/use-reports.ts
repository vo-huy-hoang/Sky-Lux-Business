import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isCanceledError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { reportsService } from '@/services/reports.service';
import {
  ExportReportPayload,
  PaginatedReportResponse,
  ReportQueryParams,
  ReportRow,
  ReportType,
} from '@/types/report';

const REPORT_STALE_TIME = 60 * 1000;
const REPORT_GC_TIME = 5 * 60 * 1000;

export function reportRetry(failureCount: number, error: unknown): boolean {
  if (isCanceledError(error)) return false;
  const status = (error as { status?: number })?.status;
  if (status === 401 || status === 403 || status === 404) return false;
  return failureCount < 2;
}

export function useReport<T extends ReportRow>(
  reportType: ReportType,
  params: ReportQueryParams,
  options?: { enabled?: boolean },
) {
  return useQuery<PaginatedReportResponse<T>>({
    queryKey: queryKeys.reports.report(reportType, params),
    queryFn: ({ signal }) => {
      switch (reportType) {
        case 'revenue':
          return reportsService.getRevenue(params, { signal }) as Promise<PaginatedReportResponse<T>>;
        case 'sales-performance':
          return reportsService.getSalesPerformance(params, { signal }) as Promise<PaginatedReportResponse<T>>;
        case 'customer':
          return reportsService.getCustomer(params, { signal }) as Promise<PaginatedReportResponse<T>>;
        case 'supplier':
          return reportsService.getSupplier(params, { signal }) as Promise<PaginatedReportResponse<T>>;
      }
    },
    enabled: options?.enabled ?? true,
    staleTime: REPORT_STALE_TIME,
    gcTime: REPORT_GC_TIME,
    retry: reportRetry,
    refetchOnWindowFocus: false,
  });
}

function downloadBlob(blob: Blob, filename: string) {
  if (typeof window === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function useReportExport() {
  return useMutation({
    mutationFn: async ({ payload, filename }: { payload: ExportReportPayload; filename: string }) => {
      const blob = await reportsService.exportReport(payload);
      downloadBlob(blob, filename);
      return blob;
    },
  });
}

export function useStyledReportExport() {
  return useMutation({
    mutationFn: async ({ payload, filename }: { payload: ExportReportPayload; filename: string }) => {
      const { rows } = await reportsService.getExportData(payload);
      const { buildReportExcel, buildReportPdf } = await import('@/lib/report-file-export');
      const { periodStart, periodEnd } = payload.filters || {};
      let blob: Blob;
      if (payload.format === 'XLSX') {
        blob = buildReportExcel(payload.reportType, rows, periodStart, periodEnd);
      } else {
        const [{ default: pdfMake }, { default: vfs }, { organizationsService }, { loadDossierPdfLogo }] =
          await Promise.all([
            import('pdfmake/build/pdfmake'),
            import('pdfmake/build/vfs_fonts'),
            import('@/services/organizations.service'),
            import('@/lib/dossier-pdf'),
          ]);
        let logo = '';
        try {
          const organization = await organizationsService.getProfile();
          if (organization.logoUrl) logo = await loadDossierPdfLogo(organization.logoUrl);
        } catch {
          // The report remains available when the organization logo cannot be loaded.
        }
        pdfMake.addVirtualFileSystem(vfs);
        blob = await pdfMake.createPdf(
          buildReportPdf(payload.reportType, rows, periodStart, periodEnd, logo),
        ).getBlob();
      }
      if (payload.format !== 'PDF') downloadBlob(blob, filename);
      return blob;
    },
  });
}

export function useSavedReports(
  params?: { page?: number; pageSize?: number; search?: string },
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: queryKeys.reports.saved(params),
    queryFn: ({ signal }) => reportsService.getSaved(params, { signal }),
    enabled: options?.enabled ?? true,
    staleTime: REPORT_STALE_TIME,
    gcTime: REPORT_GC_TIME,
    refetchOnWindowFocus: false,
  });
}

export function useReportMutations() {
  const queryClient = useQueryClient();

  const invalidateSaved = () => {
    queryClient.invalidateQueries({
      predicate: (query) =>
        Array.isArray(query.queryKey) &&
        query.queryKey[0] === 'reports' &&
        query.queryKey[1] === 'saved',
    });
  };

  const createSavedMutation = useMutation({
    mutationFn: (data: { name: string; reportType: string; filters?: Record<string, unknown> }) =>
      reportsService.createSaved(data),
    onSuccess: () => {
      invalidateSaved();
    },
  });

  const deleteSavedMutation = useMutation({
    mutationFn: (id: string) => reportsService.removeSaved(id),
    onSuccess: () => {
      invalidateSaved();
    },
  });

  return {
    createSavedMutation,
    deleteSavedMutation,
    isCreatingSaved: createSavedMutation.isPending,
    isDeletingSaved: deleteSavedMutation.isPending,
  };
}


