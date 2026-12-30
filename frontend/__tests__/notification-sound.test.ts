import {
  createNotificationSoundEngine,
  type AudioContextLike,
  type BroadcastChannelLike,
  type SoundStorageLike,
} from '@/lib/notification-sound';

function createFakeAudioContext(initialState: 'running' | 'suspended' = 'running') {
  const oscillators: Array<{
    type: OscillatorType;
    frequency: { setValueAtTime: jest.Mock };
    connect: jest.Mock;
    disconnect: jest.Mock;
    start: jest.Mock;
    stop: jest.Mock;
    onended: (() => void) | null;
  }> = [];

  const gains: Array<{
    gain: {
      setValueAtTime: jest.Mock;
      linearRampToValueAtTime: jest.Mock;
      exponentialRampToValueAtTime: jest.Mock;
    };
    connect: jest.Mock;
    disconnect: jest.Mock;
  }> = [];

  const ctx: AudioContextLike & {
    state: 'running' | 'suspended' | 'closed';
    resume: jest.Mock<Promise<void>, []>;
  } = {
    state: initialState,
    currentTime: 10,
    destination: {},
    resume: jest.fn(async () => {
      ctx.state = 'running';
    }),
    createOscillator: jest.fn(() => {
      const osc = {
        type: 'sine' as OscillatorType,
        frequency: { setValueAtTime: jest.fn() },
        connect: jest.fn(),
        disconnect: jest.fn(),
        start: jest.fn(),
        stop: jest.fn(),
        onended: null,
      };
      oscillators.push(osc);
      return osc;
    }),
    createGain: jest.fn(() => {
      const gainNode = {
        gain: {
          setValueAtTime: jest.fn(),
          linearRampToValueAtTime: jest.fn(),
          exponentialRampToValueAtTime: jest.fn(),
        },
        connect: jest.fn(),
        disconnect: jest.fn(),
      };
      gains.push(gainNode);
      return gainNode;
    }),
  };

  return { ctx, oscillators, gains };
}

function createMemoryStorage(): SoundStorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

function createChannelBus() {
  const listeners = new Set<{
    instance: BroadcastChannelLike;
    handler: ((event: { data: unknown }) => void) | null;
  }>();

  const createChannel = (): BroadcastChannelLike => {
    const entry: {
      instance: BroadcastChannelLike;
      handler: ((event: { data: unknown }) => void) | null;
    } = {
      instance: null as unknown as BroadcastChannelLike,
      handler: null,
    };

    const channel: BroadcastChannelLike = {
      postMessage: (data: unknown) => {
        for (const peer of listeners) {
          if (peer !== entry && peer.handler) {
            peer.handler({ data });
          }
        }
      },
      set onmessage(fn: ((event: { data: unknown }) => void) | null) {
        entry.handler = fn;
      },
      get onmessage() {
        return entry.handler;
      },
    };

    entry.instance = channel;
    listeners.add(entry);
    return channel;
  };

  return { createChannel };
}

describe('notification-sound deep module (Ticket 01)', () => {
  it('synthesizes a two-tone chime with smooth envelopes on a fresh notification when enabled', async () => {
    const { ctx, oscillators, gains } = createFakeAudioContext('running');
    const nowMs = Date.parse('2026-12-26T02:00:00.000Z');
    const engine = createNotificationSoundEngine({
      audioContextFactory: () => ctx,
      storage: createMemoryStorage(),
      now: () => nowMs,
      isDocumentVisible: () => true,
    });

    const played = await engine.playForNotification(
      { id: 'notif-1', createdAt: '2026-12-26T01:59:55.000Z' },
      { enabled: true },
    );

    expect(played).toBe(true);
    expect(oscillators).toHaveLength(2);
    expect(gains).toHaveLength(2);
    expect(oscillators[0].start).toHaveBeenCalledTimes(1);
    expect(oscillators[0].stop).toHaveBeenCalledTimes(1);
    expect(oscillators[1].start).toHaveBeenCalledTimes(1);
    expect(oscillators[1].stop).toHaveBeenCalledTimes(1);
    expect(gains[0].gain.linearRampToValueAtTime).toHaveBeenCalledTimes(1);
    expect(gains[0].gain.exponentialRampToValueAtTime).toHaveBeenCalledTimes(1);
    expect(gains[1].gain.linearRampToValueAtTime).toHaveBeenCalledTimes(1);
    expect(gains[1].gain.exponentialRampToValueAtTime).toHaveBeenCalledTimes(1);
  });

  it('does not play sound when disabled', async () => {
    const { ctx, oscillators } = createFakeAudioContext('running');
    const engine = createNotificationSoundEngine({
      audioContextFactory: () => ctx,
      storage: createMemoryStorage(),
      now: () => Date.parse('2026-12-26T02:00:00.000Z'),
      isDocumentVisible: () => true,
    });

    const played = await engine.playForNotification(
      { id: 'notif-muted', createdAt: '2026-12-26T01:59:59.000Z' },
      { enabled: false },
    );

    expect(played).toBe(false);
    expect(oscillators).toHaveLength(0);
  });

  it('re-checks dynamic enabled getter after hidden-tab delay so a cross-tab mute suppresses chime', async () => {
    const { ctx, oscillators } = createFakeAudioContext('running');
    const scheduledTimers: Array<() => void> = [];
    let soundEnabled = true;

    const engine = createNotificationSoundEngine({
      audioContextFactory: () => ctx,
      storage: createMemoryStorage(),
      now: () => Date.parse('2026-12-26T02:00:00.000Z'),
      isDocumentVisible: () => false,
      hiddenTabDelayMs: 120,
      scheduleTimer: (cb) => {
        scheduledTimers.push(cb);
      },
    });

    const playPromise = engine.playForNotification(
      { id: 'notif-muted-midflight', createdAt: '2026-12-26T01:59:59.000Z' },
      { enabled: () => soundEnabled },
    );

    // Another tab mutes sound while this hidden tab is waiting
    soundEnabled = false;
    expect(scheduledTimers).toHaveLength(1);
    scheduledTimers[0]();

    await expect(playPromise).resolves.toBe(false);
    expect(oscillators).toHaveLength(0);
  });

  it('still plays chime when client clock is skewed far ahead of or behind server createdAt', async () => {
    const { ctx, oscillators } = createFakeAudioContext('running');
    const skewedClientNowMs = Date.parse('2026-12-30T08:00:00.000Z');
    const engine = createNotificationSoundEngine({
      audioContextFactory: () => ctx,
      storage: createMemoryStorage(),
      now: () => skewedClientNowMs,
      isDocumentVisible: () => true,
    });

    const playedBehind = await engine.playForNotification(
      { id: 'notif-skew-ahead', createdAt: '2026-04-20T08:00:00.000Z' },
      { enabled: true },
    );
    const playedFuture = await engine.playForNotification(
      { id: 'notif-skew-behind', createdAt: '2027-01-15T08:00:00.000Z' },
      { enabled: true },
    );

    expect(playedBehind).toBe(true);
    expect(playedFuture).toBe(true);
    expect(oscillators).toHaveLength(4);
  });

  it('deduplicates repeated notification IDs in the same tab', async () => {
    const { ctx, oscillators } = createFakeAudioContext('running');
    const nowMs = Date.parse('2026-12-26T02:00:00.000Z');
    const engine = createNotificationSoundEngine({
      audioContextFactory: () => ctx,
      storage: createMemoryStorage(),
      now: () => nowMs,
      isDocumentVisible: () => true,
    });

    const first = await engine.playForNotification(
      { id: 'notif-dup', createdAt: '2026-12-26T01:59:59.000Z' },
      { enabled: true },
    );
    const second = await engine.playForNotification(
      { id: 'notif-dup', createdAt: '2026-12-26T01:59:59.000Z' },
      { enabled: true },
    );

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(oscillators).toHaveLength(2);
  });

  it('evicts oldest remembered notification IDs when bounded capacity is exceeded', async () => {
    const { ctx, oscillators } = createFakeAudioContext('running');
    const nowMs = Date.parse('2026-12-26T02:00:00.000Z');
    const engine = createNotificationSoundEngine({
      audioContextFactory: () => ctx,
      storage: null,
      now: () => nowMs,
      isDocumentVisible: () => true,
      maxRememberedIds: 2,
    });

    expect(await engine.playForNotification({ id: 'n-1' }, { enabled: true })).toBe(true);
    expect(await engine.playForNotification({ id: 'n-2' }, { enabled: true })).toBe(true);
    expect(await engine.playForNotification({ id: 'n-3' }, { enabled: true })).toBe(true);
    // n-1 was evicted when n-3 entered the 2-item bounded history
    expect(await engine.playForNotification({ id: 'n-1' }, { enabled: true })).toBe(true);
    expect(oscillators).toHaveLength(8);
  });

  it('deduplicates across multiple open tabs and prioritizes the visible tab', async () => {
    const sharedStorage = createMemoryStorage();
    const { createChannel } = createChannelBus();
    const visibleAudio = createFakeAudioContext('running');
    const hiddenAudio = createFakeAudioContext('running');
    const nowMs = Date.parse('2026-12-26T02:00:00.000Z');

    const hiddenTab = createNotificationSoundEngine({
      audioContextFactory: () => hiddenAudio.ctx,
      storage: sharedStorage,
      channelFactory: createChannel,
      now: () => nowMs,
      isDocumentVisible: () => false,
      hiddenTabDelayMs: 20,
    });

    const visibleTab = createNotificationSoundEngine({
      audioContextFactory: () => visibleAudio.ctx,
      storage: sharedStorage,
      channelFactory: createChannel,
      now: () => nowMs,
      isDocumentVisible: () => true,
      hiddenTabDelayMs: 20,
    });

    // Hidden tab receives event slightly earlier, but yields to visible tab
    const [hiddenPlayed, visiblePlayed] = await Promise.all([
      hiddenTab.playForNotification(
        { id: 'notif-multi-1', createdAt: '2026-12-26T01:59:59.000Z' },
        { enabled: true },
      ),
      visibleTab.playForNotification(
        { id: 'notif-multi-1', createdAt: '2026-12-26T01:59:59.000Z' },
        { enabled: true },
      ),
    ]);

    expect(visiblePlayed).toBe(true);
    expect(hiddenPlayed).toBe(false);
    expect(visibleAudio.oscillators).toHaveLength(2);
    expect(hiddenAudio.oscillators).toHaveLength(0);
  });

  it('allows an unlocked hidden tab to play if the visible tab is autoplay-blocked', async () => {
    const sharedStorage = createMemoryStorage();
    const { createChannel } = createChannelBus();
    const blockedVisibleAudio = createFakeAudioContext('suspended');
    blockedVisibleAudio.ctx.resume.mockRejectedValueOnce(new Error('NotAllowedError'));
    const unlockedHiddenAudio = createFakeAudioContext('running');
    const nowMs = Date.parse('2026-12-26T02:00:00.000Z');

    const visibleTab = createNotificationSoundEngine({
      audioContextFactory: () => blockedVisibleAudio.ctx,
      storage: sharedStorage,
      channelFactory: createChannel,
      now: () => nowMs,
      isDocumentVisible: () => true,
      hiddenTabDelayMs: 20,
    });

    const hiddenTab = createNotificationSoundEngine({
      audioContextFactory: () => unlockedHiddenAudio.ctx,
      storage: sharedStorage,
      channelFactory: createChannel,
      now: () => nowMs,
      isDocumentVisible: () => false,
      hiddenTabDelayMs: 20,
    });

    const [visiblePlayed, hiddenPlayed] = await Promise.all([
      visibleTab.playForNotification(
        { id: 'notif-fallback-1', createdAt: '2026-12-26T01:59:59.000Z' },
        { enabled: true },
      ),
      hiddenTab.playForNotification(
        { id: 'notif-fallback-1', createdAt: '2026-12-26T01:59:59.000Z' },
        { enabled: true },
      ),
    ]);

    expect(visiblePlayed).toBe(false);
    expect(hiddenPlayed).toBe(true);
    expect(blockedVisibleAudio.oscillators).toHaveLength(0);
    expect(unlockedHiddenAudio.oscillators).toHaveLength(2);
  });

  it('keeps unlock listeners armed after non-activating keydown and removes them cleanly on teardown', async () => {
    const { ctx, oscillators } = createFakeAudioContext('suspended');
    // First keydown (e.g. Shift/Escape) does not transition AudioContext to running
    ctx.resume.mockImplementationOnce(async () => {});
    const target = new EventTarget();
    const engine = createNotificationSoundEngine({
      audioContextFactory: () => ctx,
      storage: createMemoryStorage(),
      eventTarget: target,
      scheduleTimer: (cb) => cb(),
    });

    const cleanup = engine.armUnlockOnFirstGesture();
    target.dispatchEvent(new Event('keydown'));
    await Promise.resolve();
    await Promise.resolve();
    expect(ctx.state).toBe('suspended');
    expect(oscillators).toHaveLength(0);

    // Next real activating pointerdown succeeds and auto-disarms listeners
    target.dispatchEvent(new Event('pointerdown'));
    await Promise.resolve();
    await Promise.resolve();
    expect(ctx.state).toBe('running');
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(oscillators).toHaveLength(0);

    target.dispatchEvent(new Event('keydown'));
    await Promise.resolve();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    cleanup();

    // Teardown BEFORE any gesture prevents future gestures from calling resume
    const secondAudio = createFakeAudioContext('suspended');
    const secondTarget = new EventTarget();
    const secondEngine = createNotificationSoundEngine({
      audioContextFactory: () => secondAudio.ctx,
      storage: createMemoryStorage(),
      eventTarget: secondTarget,
    });
    const disposeBeforeGesture = secondEngine.armUnlockOnFirstGesture();
    disposeBeforeGesture();
    secondTarget.dispatchEvent(new Event('pointerdown'));
    await Promise.resolve();
    expect(secondAudio.ctx.resume).not.toHaveBeenCalled();
  });

  it('does not queue stale chimes when Chromium resume() hangs pending before first click', async () => {
    const { ctx, oscillators } = createFakeAudioContext('suspended');
    const resumeResolvers: Array<() => void> = [];
    ctx.resume.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resumeResolvers.push(() => {
            ctx.state = 'running';
            resolve();
          });
        }),
    );

    const scheduledTimers: Array<() => void> = [];
    const nowMs = Date.parse('2026-12-26T02:00:00.000Z');
    const engine = createNotificationSoundEngine({
      audioContextFactory: () => ctx,
      storage: createMemoryStorage(),
      now: () => nowMs,
      isDocumentVisible: () => true,
      scheduleTimer: (cb) => {
        scheduledTimers.push(cb);
      },
    });

    const playPromise = engine.playForNotification(
      { id: 'notif-pre-click', createdAt: '2026-12-26T01:59:59.000Z' },
      { enabled: true },
    );

    // Timeout fires while resume() is still pending -> resolves cleanly as false
    expect(scheduledTimers).toHaveLength(1);
    scheduledTimers[0]();
    await expect(playPromise).resolves.toBe(false);

    // Later user click unblocks the hanging resume() -> must NOT burst old chime
    resumeResolvers[0]?.();
    await Promise.resolve();
    expect(oscillators).toHaveLength(0);
  });

  it('silently absorbs missing Web Audio support and autoplay NotAllowedError rejections', async () => {
    const missingEngine = createNotificationSoundEngine({
      audioContextFactory: () => null,
      storage: createMemoryStorage(),
      now: () => Date.parse('2026-12-26T02:00:00.000Z'),
      isDocumentVisible: () => true,
    });

    await expect(missingEngine.unlock()).resolves.toBe(false);
    await expect(
      missingEngine.playForNotification(
        { id: 'notif-no-audio', createdAt: '2026-12-26T01:59:59.000Z' },
        { enabled: true },
      ),
    ).resolves.toBe(false);

    const { ctx, oscillators } = createFakeAudioContext('suspended');
    ctx.resume.mockRejectedValueOnce(new Error('NotAllowedError'));

    const blockedEngine = createNotificationSoundEngine({
      audioContextFactory: () => ctx,
      storage: createMemoryStorage(),
      now: () => Date.parse('2026-12-26T02:00:00.000Z'),
      isDocumentVisible: () => true,
    });

    await expect(
      blockedEngine.playForNotification(
        { id: 'notif-blocked', createdAt: '2026-12-26T01:59:59.000Z' },
        { enabled: true },
      ),
    ).resolves.toBe(false);
    expect(oscillators).toHaveLength(0);
  });
});
