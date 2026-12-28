import React from 'react';
import { render, act } from '@testing-library/react';
import { useSseLifecycle, UseSseLifecycleOptions } from '@/hooks/useSseLifecycle';

class MockEventSource {
  static instances: MockEventSource[] = [];
  url: string;
  options: { withCredentials?: boolean };
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  close = jest.fn();

  constructor(url: string, options: { withCredentials?: boolean } = {}) {
    this.url = url;
    this.options = options;
    MockEventSource.instances.push(this);
  }
}

function SseHarness(props: UseSseLifecycleOptions) {
  useSseLifecycle(props);
  return <div data-testid="sse-harness" />;
}

describe('useSseLifecycle hook', () => {
  const originalEventSource = global.EventSource;
  let visibilityStateValue: DocumentVisibilityState = 'visible';

  beforeEach(() => {
    jest.useFakeTimers();
    MockEventSource.instances = [];
    visibilityStateValue = 'visible';
    (global as unknown as { EventSource: unknown }).EventSource = MockEventSource;

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibilityStateValue,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    (global as unknown as { EventSource: typeof EventSource }).EventSource =
      originalEventSource;
  });

  it('connects when enabled and skips connecting when enabled is false', () => {
    const onStatusChange = jest.fn();
    const onMessage = jest.fn();

    const { rerender } = render(
      <SseHarness
        url="/api/stream"
        enabled={false}
        onStatusChange={onStatusChange}
        onMessage={onMessage}
      />,
    );
    expect(MockEventSource.instances).toHaveLength(0);

    rerender(
      <SseHarness
        url="/api/stream"
        enabled
        onStatusChange={onStatusChange}
        onMessage={onMessage}
      />,
    );
    expect(MockEventSource.instances).toHaveLength(1);
    expect(MockEventSource.instances[0].url).toBe('/api/stream');
    expect(MockEventSource.instances[0].options).toEqual({
      withCredentials: true,
    });
  });

  it('handles onopen, backoff reconnects, maxRetries cap, and hidden tab timer suppression', () => {
    const onStatusChange = jest.fn();
    const onAttemptChange = jest.fn();
    const onOpen = jest.fn();
    const onMessage = jest.fn();

    render(
      <SseHarness
        url="/api/stream"
        maxRetries={2}
        onStatusChange={onStatusChange}
        onAttemptChange={onAttemptChange}
        onOpen={onOpen}
        onMessage={onMessage}
      />,
    );

    const es1 = MockEventSource.instances[0];
    act(() => {
      es1.onopen?.();
    });
    expect(onStatusChange).toHaveBeenCalledWith('connected');
    expect(onAttemptChange).toHaveBeenCalledWith(0);
    expect(onOpen).toHaveBeenCalledTimes(1);

    // Attempt 1 error while visible -> schedules reconnect
    act(() => {
      es1.onerror?.();
    });
    expect(es1.close).toHaveBeenCalled();
    expect(onAttemptChange).toHaveBeenLastCalledWith(1);
    expect(onStatusChange).toHaveBeenLastCalledWith('reconnecting');

    act(() => {
      jest.runOnlyPendingTimers();
    });
    expect(MockEventSource.instances).toHaveLength(2);

    // Attempt 2 error while hidden -> defers timer
    visibilityStateValue = 'hidden';
    act(() => {
      MockEventSource.instances[1].onerror?.();
    });
    expect(onAttemptChange).toHaveBeenLastCalledWith(2);
    act(() => {
      jest.runOnlyPendingTimers();
    });
    expect(MockEventSource.instances).toHaveLength(2);

    // Visibility visible while disconnected -> immediate reconnect with reset attempt 0
    visibilityStateValue = 'visible';
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(onAttemptChange).toHaveBeenLastCalledWith(0);
    expect(MockEventSource.instances).toHaveLength(3);

    // Visible while connected -> triggers onVisibleWhileConnected instead of reopening
    // Exhaust retries past maxRetries=2 -> reconnect_failed
    act(() => {
      MockEventSource.instances[2].onerror?.();
      jest.runOnlyPendingTimers();
    });
    act(() => {
      MockEventSource.instances[3].onerror?.();
      jest.runOnlyPendingTimers();
    });
    act(() => {
      MockEventSource.instances[4].onerror?.();
    });
    expect(onStatusChange).toHaveBeenLastCalledWith('reconnect_failed');
  });

  it('handles offline/online recovery, token refresh, manual retry, and unmount cleanup', () => {
    const onStatusChange = jest.fn();
    const onAttemptChange = jest.fn();
    const onVisibleWhileConnected = jest.fn();
    const onCleanup = jest.fn();
    const onMessage = jest.fn();

    const { rerender, unmount } = render(
      <SseHarness
        url="/api/stream"
        reconnectTrigger={0}
        onStatusChange={onStatusChange}
        onAttemptChange={onAttemptChange}
        onVisibleWhileConnected={onVisibleWhileConnected}
        onCleanup={onCleanup}
        onMessage={onMessage}
      />,
    );

    const es1 = MockEventSource.instances[0];
    act(() => {
      es1.onopen?.();
    });

    // Visible while connected syncs delta
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(onVisibleWhileConnected).toHaveBeenCalledTimes(1);

    // Offline closes ES and sets offline status
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(es1.close).toHaveBeenCalled();
    expect(onStatusChange).toHaveBeenLastCalledWith('offline');

    // Online immediately reconnects
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(onStatusChange).toHaveBeenLastCalledWith('reconnecting');
    expect(MockEventSource.instances).toHaveLength(2);

    // Token refresh re-establishes ES connection
    act(() => {
      window.dispatchEvent(new Event('skylux:token-refreshed'));
    });
    expect(MockEventSource.instances[1].close).toHaveBeenCalled();
    expect(MockEventSource.instances).toHaveLength(3);

    // Manual retry trigger reconnects immediately
    rerender(
      <SseHarness
        url="/api/stream"
        reconnectTrigger={1}
        onStatusChange={onStatusChange}
        onAttemptChange={onAttemptChange}
        onVisibleWhileConnected={onVisibleWhileConnected}
        onCleanup={onCleanup}
        onMessage={onMessage}
      />,
    );
    expect(MockEventSource.instances).toHaveLength(4);

    // Unmount closes active EventSource and fires onCleanup
    unmount();
    expect(MockEventSource.instances[3].close).toHaveBeenCalled();
    expect(onCleanup).toHaveBeenCalled();
  });

  it('resets attempt counter after maxRetries on token refresh, skips reconnect while offline, and closes immediately on session teardown', () => {
    const onStatusChange = jest.fn();
    const onAttemptChange = jest.fn();
    const onMessage = jest.fn();

    render(
      <SseHarness
        url="/api/stream"
        maxRetries={1}
        onStatusChange={onStatusChange}
        onAttemptChange={onAttemptChange}
        onMessage={onMessage}
      />,
    );

    // Exhaust maxRetries=1 -> reconnect_failed
    act(() => {
      MockEventSource.instances[0].onerror?.();
      jest.runOnlyPendingTimers();
    });
    act(() => {
      MockEventSource.instances[1].onerror?.();
    });
    expect(onStatusChange).toHaveBeenLastCalledWith('reconnect_failed');

    // Token refresh resets attempt counter back to 0 so a subsequent transient error gets full retry budget
    act(() => {
      window.dispatchEvent(new Event('skylux:token-refreshed'));
    });
    expect(onAttemptChange).toHaveBeenLastCalledWith(0);
    expect(MockEventSource.instances).toHaveLength(3);

    act(() => {
      MockEventSource.instances[2].onerror?.();
    });
    expect(onAttemptChange).toHaveBeenLastCalledWith(1);
    expect(onStatusChange).toHaveBeenLastCalledWith('reconnecting');

    // Reconnect timer opens instance 3
    act(() => {
      jest.runOnlyPendingTimers();
    });
    expect(MockEventSource.instances).toHaveLength(4);

    // Session teardown closes active EventSource immediately
    act(() => {
      window.dispatchEvent(new Event('skylux:session-teardown'));
    });
    expect(MockEventSource.instances[3].close).toHaveBeenCalled();

    // Visibility change while navigator.onLine === false must NOT reconnect
    const onlineGetter = jest.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      const countBefore = MockEventSource.instances.length;
      visibilityStateValue = 'visible';
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(MockEventSource.instances).toHaveLength(countBefore);
    } finally {
      onlineGetter.mockRestore();
    }
  });
});
