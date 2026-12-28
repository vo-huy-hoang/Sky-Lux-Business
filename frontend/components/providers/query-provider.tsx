'use client';

import React, { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { isCanceledError } from '@/lib/api-client';

const NON_RETRYABLE_HTTP_STATUSES = new Set([401, 403, 404, 429]);

export function defaultQueryRetry(failureCount: number, error: unknown): boolean {
  if (isCanceledError(error)) return false;

  const candidate = error as
    | {
        status?: number;
        isRateLimited?: boolean;
        response?: { status?: number };
      }
    | null
    | undefined;

  if (candidate?.isRateLimited) return false;

  const status = candidate?.status ?? candidate?.response?.status;
  if (typeof status === 'number' && NON_RETRYABLE_HTTP_STATUSES.has(status)) {
    return false;
  }

  return failureCount < 1;
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000, // 1 minute
            retry: defaultQueryRetry,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
