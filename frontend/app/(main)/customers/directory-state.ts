import type {
  CustomerItem,
  CustomerSummaryMetrics,
  PaginatedCustomersResponse,
} from '@/types/customer';
import { isCorporateCustomerType } from '@/lib/customer-classification';

export type CustomerDirectoryViewState = 'loading' | 'error' | 'empty' | 'ready';

export interface CustomerDirectorySummaryDisplay {
  total: number | '—';
  active: number | '—';
  business: number | '—';
  individual: number | '—';
}

const DEFAULT_ERROR_MESSAGE =
  'Không thể tải danh sách khách hàng. Vui lòng thử lại sau.';

/**
 * Extracts a safe, bounded user-facing error message from an unknown query failure.
 */
export function extractSafeCustomerErrorMessage(error: unknown): string {
  if (!error) return DEFAULT_ERROR_MESSAGE;

  const responseMessage = (
    error as { response?: { data?: { message?: unknown } } }
  )?.response?.data?.message;

  const joinedResponseMessage = Array.isArray(responseMessage)
    ? responseMessage
        .filter((entry): entry is string => typeof entry === 'string')
        .map((entry) => entry.trim())
        .filter(Boolean)
        .join('; ')
    : '';

  const rawMessage =
    typeof responseMessage === 'string'
      ? responseMessage
      : Array.isArray(responseMessage)
        ? joinedResponseMessage
        : error instanceof Error
          ? error.message
          : typeof (error as { message?: unknown })?.message === 'string'
            ? (error as { message: string }).message
            : '';

  const trimmed = rawMessage.trim();
  if (
    !trimmed ||
    trimmed === '[object Object]' ||
    /<[a-z][\s\S]*>/i.test(trimmed)
  ) {
    return DEFAULT_ERROR_MESSAGE;
  }

  return trimmed.length > 240 ? `${trimmed.slice(0, 237)}...` : trimmed;
}

export function resolveCustomerDirectoryViewState(params: {
  isLoading: boolean;
  isError: boolean;
  items: CustomerItem[];
}): CustomerDirectoryViewState {
  if (params.isError) return 'error';
  if (params.isLoading) return 'loading';
  if (params.items.length === 0) return 'empty';
  return 'ready';
}

const UNAVAILABLE_SUMMARY: CustomerDirectorySummaryDisplay = {
  total: '—',
  active: '—',
  business: '—',
  individual: '—',
};

export function resolveCustomerDirectorySummary(params: {
  isError: boolean;
  isSummaryError?: boolean;
  serverSummary?: CustomerSummaryMetrics;
  summaryData?: PaginatedCustomersResponse;
  data?: PaginatedCustomersResponse;
}): CustomerDirectorySummaryDisplay {
  if (params.isError || (!params.serverSummary && params.isSummaryError)) {
    return UNAVAILABLE_SUMMARY;
  }

  if (params.serverSummary) {
    return params.serverSummary;
  }

  const items = params.summaryData?.data || params.data?.data || [];
  return {
    total: params.summaryData?.meta?.total ?? params.data?.meta?.total ?? 0,
    active: items.filter((item) => item.status === 'ACTIVE').length,
    business: items.filter((item) => isCorporateCustomerType(item.customerType)).length,
    individual: items.filter((item) => item.customerType === 'INDIVIDUAL').length,
  };
}
