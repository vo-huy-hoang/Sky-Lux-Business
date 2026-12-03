import { http, RequestOptions } from '@/lib/http-transport';
import {
  FinanceSummaryResponse,
  PaginatedPaymentsResponse,
  PaymentItem,
  CreatePaymentInput,
  UpdatePaymentInput,
} from '@/types/payment';

export const paymentsService = {
  getPaymentsByDossier: (dossierId: string, options?: RequestOptions): Promise<PaginatedPaymentsResponse> =>
    http.getPaginated<PaymentItem>(`/dossiers/${dossierId}/payments`, {
      signal: options?.signal,
    }),

  getFinanceSummary: (dossierId: string, options?: RequestOptions): Promise<FinanceSummaryResponse> =>
    http.get<FinanceSummaryResponse>(`/dossiers/${dossierId}/finance-summary`, {
      signal: options?.signal,
    }),

  getPaymentDetail: (id: string, options?: RequestOptions): Promise<{ data: PaymentItem }> =>
    http.get<{ data: PaymentItem }>(`/payments/${id}`, {
      signal: options?.signal,
    }),

  createPayment: (dossierId: string, data: CreatePaymentInput): Promise<{ data: PaymentItem }> =>
    http.post<{ data: PaymentItem }>(`/dossiers/${dossierId}/payments`, data),

  updatePayment: (id: string, data: UpdatePaymentInput): Promise<{ data: PaymentItem }> =>
    http.patch<{ data: PaymentItem }>(`/payments/${id}`, data),
};
