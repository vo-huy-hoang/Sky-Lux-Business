import { useCallback, useEffect, useRef, useState } from 'react';
import { calculateSseBackoffWithJitter } from '@/lib/backoff';

export type SseLifecycleStatus =
  | 'connected'
  | 'reconnecting'
  | 'offline'
  | 'reconnect_failed';

export interface UseSseLifecycleOptions {
  url: string;
  enabled?: boolean;
  maxRetries?: number;
  reconnectTrigger?: number;
  authKey?: unknown;
  onStatusChange: (status: SseLifecycleStatus) => void;
  onAttemptChange?: (attempt: number) => void;
  onBeforeConnect?: () => void;
  onOpen?: () => void;
  onMessage: (event: MessageEvent) => void;
  onVisibleWhileConnected?: () => void;
  onCleanup?: () => void;
}

const DEFAULT_MAX_RETRIES = 10;

/**
 * Shared Server-Sent Events (SSE) connection lifecycle hook.
 * Centralizes EventSource setup, exponential backoff with jitter,
 * `skylux:token-refreshed`, `online`/`offline`, `visibilitychange`,
 * manual reconnect triggers, and clean timer/socket teardown.
 */
export function useSseLifecycle({
  url,
  enabled = true,
  maxRetries = DEFAULT_MAX_RETRIES,
  reconnectTrigger = 0,
  authKey,
  onStatusChange,
  onAttemptChange,
  onBeforeConnect,
  onOpen,
  onMessage,
  onVisibleWhileConnected,
  onCleanup,
}: UseSseLifecycleOptions) {
  const [refreshTick, setRefreshTick] = useState(0);

  const eventSourceRef = useRef<EventSource | null>(null);
  const retryTimerRef = useRef<NodeJS.Timeout | null>(null);
  const attemptRef = useRef(0);
  const connectRef = useRef<() => void>(() => {});

  const prevReconnectTriggerRef = useRef(reconnectTrigger);

  const callbacksRef = useRef({
    onStatusChange,
    onAttemptChange,
    onBeforeConnect,
    onOpen,
    onMessage,
    onVisibleWhileConnected,
    onCleanup,
  });

  useEffect(() => {
    callbacksRef.current = {
      onStatusChange,
      onAttemptChange,
      onBeforeConnect,
      onOpen,
      onMessage,
      onVisibleWhileConnected,
      onCleanup,
    };
  });

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const closeEventSource = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleTokenRefreshed = () => {
      setRefreshTick((t) => t + 1);
    };
    window.addEventListener('skylux:token-refreshed', handleTokenRefreshed);
    return () => {
      window.removeEventListener('skylux:token-refreshed', handleTokenRefreshed);
    };
  }, []);

  const connect = useCallback(() => {
    if (!enabled || typeof window === 'undefined') return;

    closeEventSource();

    try {
      callbacksRef.current.onBeforeConnect?.();
      const eventSource = new EventSource(url, { withCredentials: true });
      eventSourceRef.current = eventSource;

      eventSource.onopen = () => {
        if (eventSourceRef.current !== eventSource) return;
        attemptRef.current = 0;
        callbacksRef.current.onAttemptChange?.(0);
        callbacksRef.current.onStatusChange('connected');
        callbacksRef.current.onOpen?.();
      };

      eventSource.onmessage = (event) => {
        if (eventSourceRef.current !== eventSource) return;
        callbacksRef.current.onMessage(event);
      };

      eventSource.onerror = () => {
        if (eventSourceRef.current !== eventSource) return;
        eventSource.close();
        eventSourceRef.current = null;

        const nextAttempt = attemptRef.current + 1;
        attemptRef.current = nextAttempt;
        callbacksRef.current.onAttemptChange?.(nextAttempt);

        if (nextAttempt > maxRetries) {
          callbacksRef.current.onStatusChange('reconnect_failed');
          return;
        }

        callbacksRef.current.onStatusChange('reconnecting');

        if (
          typeof document !== 'undefined' &&
          document.visibilityState === 'hidden'
        ) {
          return;
        }

        const delay = calculateSseBackoffWithJitter(nextAttempt);
        clearRetryTimer();
        retryTimerRef.current = setTimeout(() => {
          connectRef.current();
        }, delay);
      };
    } catch {
      callbacksRef.current.onStatusChange('reconnecting');
    }
  }, [clearRetryTimer, closeEventSource, enabled, maxRetries, url]);

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  // Manual retry trigger from Header UI banner/indicator
  useEffect(() => {
    if (reconnectTrigger === prevReconnectTriggerRef.current) return;
    prevReconnectTriggerRef.current = reconnectTrigger;
    if (!enabled || reconnectTrigger <= 0) return;
    clearRetryTimer();
    attemptRef.current = 0;
    callbacksRef.current.onAttemptChange?.(0);
    callbacksRef.current.onStatusChange('reconnecting');
    connectRef.current();
  }, [clearRetryTimer, enabled, reconnectTrigger]);

  // Main SSE connection + online/offline/visibility/teardown lifecycle
  useEffect(() => {
    void authKey;
    if (!enabled || typeof window === 'undefined') return;

    attemptRef.current = 0;
    callbacksRef.current.onAttemptChange?.(0);
    connect();

    const triggerImmediateReconnect = () => {
      clearRetryTimer();
      attemptRef.current = 0;
      callbacksRef.current.onAttemptChange?.(0);
      callbacksRef.current.onStatusChange('reconnecting');
      connectRef.current();
    };

    const handleOnline = () => {
      triggerImmediateReconnect();
    };

    const handleOffline = () => {
      callbacksRef.current.onStatusChange('offline');
      closeEventSource();
      clearRetryTimer();
    };

    const handleSessionTeardown = () => {
      clearRetryTimer();
      closeEventSource();
      attemptRef.current = 0;
      callbacksRef.current.onAttemptChange?.(0);
    };

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'visible') {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          return;
        }
        if (!eventSourceRef.current) {
          triggerImmediateReconnect();
        } else {
          callbacksRef.current.onVisibleWhileConnected?.();
        }
      } else {
        clearRetryTimer();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('skylux:session-teardown', handleSessionTeardown);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(
        'skylux:session-teardown',
        handleSessionTeardown,
      );
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearRetryTimer();
      closeEventSource();
      callbacksRef.current.onCleanup?.();
    };
  }, [authKey, clearRetryTimer, closeEventSource, connect, enabled, refreshTick]);
}
