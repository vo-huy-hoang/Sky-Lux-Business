import { defaultQueryRetry } from '@/components/providers/query-provider';

describe('QueryProvider defaultQueryRetry', () => {
  it('never retries HTTP 429 rate-limited errors', () => {
    expect(
      defaultQueryRetry(0, { status: 429, isRateLimited: true, lockoutSeconds: 45 }),
    ).toBe(false);
    expect(defaultQueryRetry(0, { status: 429 })).toBe(false);
    expect(defaultQueryRetry(0, { response: { status: 429 } })).toBe(false);
    expect(defaultQueryRetry(0, { isRateLimited: true })).toBe(false);
  });

  it('never retries non-retryable client auth/not-found or canceled errors', () => {
    expect(defaultQueryRetry(0, { status: 401 })).toBe(false);
    expect(defaultQueryRetry(0, { status: 403 })).toBe(false);
    expect(defaultQueryRetry(0, { response: { status: 404 } })).toBe(false);

    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    expect(defaultQueryRetry(0, abortErr)).toBe(false);
  });

  it('retries transient 5xx/network errors once', () => {
    expect(defaultQueryRetry(0, { status: 500 })).toBe(true);
    expect(defaultQueryRetry(1, { status: 500 })).toBe(false);
    expect(defaultQueryRetry(0, new Error('Network Error'))).toBe(true);
    expect(defaultQueryRetry(1, new Error('Network Error'))).toBe(false);
  });
});
