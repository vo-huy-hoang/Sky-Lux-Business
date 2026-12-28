export interface AudioParamLike {
  setValueAtTime: (value: number, startTime: number) => unknown;
  linearRampToValueAtTime: (value: number, endTime: number) => unknown;
  exponentialRampToValueAtTime: (value: number, endTime: number) => unknown;
}

export interface OscillatorNodeLike {
  type: OscillatorType;
  frequency: Pick<AudioParamLike, 'setValueAtTime'>;
  connect: (destination: unknown) => unknown;
  disconnect: () => void;
  start: (when?: number) => void;
  stop: (when?: number) => void;
  onended: (() => void) | null;
}

export interface GainNodeLike {
  gain: AudioParamLike;
  connect: (destination: unknown) => unknown;
  disconnect: () => void;
}

export type AudioContextStateLike = 'running' | 'suspended' | 'closed';

export interface AudioContextLike {
  state: AudioContextStateLike;
  currentTime: number;
  destination: unknown;
  resume: () => Promise<void>;
  createOscillator: () => OscillatorNodeLike;
  createGain: () => GainNodeLike;
}

export interface SoundStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

interface SoundClaimMessage {
  type: 'claimed';
  id: string;
  ts: number;
}

export interface BroadcastChannelLike {
  postMessage: (data: SoundClaimMessage) => void;
  onmessage: ((event: { data: unknown }) => void) | null;
}

export interface NotificationSoundEvent {
  id: string;
  createdAt?: string;
}

export interface NotificationSoundPlayOptions {
  enabled: boolean | (() => boolean);
}

export interface NotificationSoundEngine {
  armUnlockOnFirstGesture: () => () => void;
  unlock: () => Promise<boolean>;
  playForNotification: (
    event: NotificationSoundEvent,
    options: NotificationSoundPlayOptions,
  ) => Promise<boolean>;
}

export interface NotificationSoundDeps {
  audioContextFactory?: () => AudioContextLike | null;
  storage?: SoundStorageLike | null;
  channelFactory?: () => BroadcastChannelLike | null;
  eventTarget?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null;
  now?: () => number;
  isDocumentVisible?: () => boolean;
  scheduleTimer?: (callback: () => void, delayMs: number) => void;
  hiddenTabDelayMs?: number;
  freshnessWindowMs?: number;
  maxRememberedIds?: number;
  resumeTimeoutMs?: number;
  random?: () => number;
}

const CLAIM_STORAGE_KEY = 'skylux:notification-sound-claims';
const BROADCAST_CHANNEL_NAME = 'skylux-notification-sound';
const DEFAULT_FRESHNESS_WINDOW_MS = 60_000;
const DEFAULT_HIDDEN_TAB_DELAY_MS = 120;
const DEFAULT_HIDDEN_TAB_JITTER_MS = 40;
const DEFAULT_RESUME_TIMEOUT_MS = 50;
const DEFAULT_MAX_REMEMBERED_IDS = 100;
const MAX_PERSISTED_CLAIMS = 50;

// Warm, restrained two-tone ascending fourth chime (G5 -> C6)
const CHIME_NOTES = [
  { frequencyHz: 783.99, offsetSec: 0, peakGain: 0.12, durationSec: 0.17 },
  { frequencyHz: 1046.5, offsetSec: 0.095, peakGain: 0.11, durationSec: 0.255 },
] as const;

function createDefaultAudioContext(): AudioContextLike | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtor) return null;
  try {
    return new AudioCtor() as unknown as AudioContextLike;
  } catch {
    return null;
  }
}

function getDefaultStorage(): SoundStorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function createDefaultBroadcastChannel(): BroadcastChannelLike | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  try {
    return new BroadcastChannel(
      BROADCAST_CHANNEL_NAME,
    ) as unknown as BroadcastChannelLike;
  } catch {
    return null;
  }
}

function defaultIsDocumentVisible(): boolean {
  if (typeof document === 'undefined') return true;
  return document.visibilityState === 'visible';
}

function defaultScheduleTimer(callback: () => void, delayMs: number): void {
  setTimeout(callback, delayMs);
}

function isSoundClaimMessage(value: unknown): value is SoundClaimMessage {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return candidate.type === 'claimed' && typeof candidate.id === 'string';
}

export function createNotificationSoundEngine(
  deps: NotificationSoundDeps = {},
): NotificationSoundEngine {
  const audioContextFactory = deps.audioContextFactory ?? createDefaultAudioContext;
  const storage = deps.storage !== undefined ? deps.storage : getDefaultStorage();
  const channelFactory =
    deps.channelFactory !== undefined
      ? deps.channelFactory
      : createDefaultBroadcastChannel;
  const getEventTarget = () =>
    deps.eventTarget !== undefined
      ? deps.eventTarget
      : typeof window !== 'undefined'
        ? window
        : null;
  const now = deps.now ?? (() => Date.now());
  const isDocumentVisible = deps.isDocumentVisible ?? defaultIsDocumentVisible;
  const scheduleTimer = deps.scheduleTimer ?? defaultScheduleTimer;
  const hiddenTabDelayMs = deps.hiddenTabDelayMs ?? DEFAULT_HIDDEN_TAB_DELAY_MS;
  const freshnessWindowMs = deps.freshnessWindowMs ?? DEFAULT_FRESHNESS_WINDOW_MS;
  const maxRememberedIds = deps.maxRememberedIds ?? DEFAULT_MAX_REMEMBERED_IDS;
  const resumeTimeoutMs = deps.resumeTimeoutMs ?? DEFAULT_RESUME_TIMEOUT_MS;
  const random = deps.random ?? Math.random;

  let audioCtx: AudioContextLike | null = null;
  let channel: BroadcastChannelLike | null = null;
  let channelInitialized = false;
  const rememberedIds = new Set<string>();

  const wait = (delayMs: number): Promise<void> =>
    new Promise((resolve) => {
      scheduleTimer(resolve, delayMs);
    });

  const rememberId = (id: string) => {
    if (!id || rememberedIds.has(id)) return;
    if (rememberedIds.size >= maxRememberedIds) {
      const oldest = rememberedIds.values().next().value;
      if (oldest !== undefined) {
        rememberedIds.delete(oldest);
      }
    }
    rememberedIds.add(id);
  };

  const ensureChannel = (): BroadcastChannelLike | null => {
    if (!channelInitialized) {
      channelInitialized = true;
      channel = channelFactory ? channelFactory() : null;
      if (channel) {
        channel.onmessage = (event) => {
          if (isSoundClaimMessage(event?.data)) {
            rememberId(event.data.id);
          }
        };
      }
    }
    return channel;
  };

  const ensureAudioContext = (): AudioContextLike | null => {
    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = audioContextFactory();
    }
    return audioCtx;
  };

  const readPersistedClaims = (currentTimeMs: number): Record<string, number> => {
    if (!storage) return {};
    try {
      const raw = storage.getItem(CLAIM_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') return {};

      const active: Record<string, number> = {};
      for (const [id, ts] of Object.entries(parsed)) {
        if (typeof ts === 'number' && currentTimeMs - ts <= freshnessWindowMs) {
          active[id] = ts;
        }
      }
      return active;
    } catch {
      return {};
    }
  };

  const writePersistedClaims = (claims: Record<string, number>) => {
    if (!storage) return;
    try {
      const entries = Object.entries(claims)
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_PERSISTED_CLAIMS);
      storage.setItem(CLAIM_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // Ignore storage quota or restricted browser context errors
    }
  };

  const tryClaimNotification = (id: string, currentTimeMs: number): boolean => {
    if (!id) return true;
    if (rememberedIds.has(id)) return false;

    const claims = readPersistedClaims(currentTimeMs);
    if (claims[id] !== undefined) {
      rememberId(id);
      return false;
    }

    claims[id] = currentTimeMs;
    writePersistedClaims(claims);
    rememberId(id);

    try {
      ensureChannel()?.postMessage({ type: 'claimed', id, ts: currentTimeMs });
    } catch {
      // Ignore cross-tab channel posting errors
    }

    return true;
  };

  const isFreshNotification = (
    createdAt: string | undefined,
    currentTimeMs: number,
  ): boolean => {
    if (!createdAt) return true;
    const parsedMs = Date.parse(createdAt);
    if (Number.isNaN(parsedMs)) return true;
    return currentTimeMs - parsedMs <= freshnessWindowMs;
  };

  const synthesizeChime = (ctx: AudioContextLike): boolean => {
    try {
      const baseTime = ctx.currentTime;
      for (const note of CHIME_NOTES) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startAt = baseTime + note.offsetSec;
        const attackEnd = startAt + 0.008;
        const decayEnd = startAt + note.durationSec;

        osc.type = 'sine';
        osc.frequency.setValueAtTime(note.frequencyHz, startAt);

        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.linearRampToValueAtTime(note.peakGain, attackEnd);
        gain.gain.exponentialRampToValueAtTime(0.0001, decayEnd);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.onended = () => {
          try {
            osc.disconnect();
            gain.disconnect();
          } catch {
            // Ignore cleanup errors on already-disconnected nodes
          }
        };

        osc.start(startAt);
        osc.stop(decayEnd + 0.01);
      }
      return true;
    } catch {
      return false;
    }
  };

  const unlock = async (): Promise<boolean> => {
    const ctx = ensureAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'running') return true;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
        return String(ctx.state) === 'running';
      } catch {
        return false;
      }
    }
    return false;
  };

  const tryUnlockNonBlocking = async (): Promise<boolean> => {
    const ctx = ensureAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'running') return true;
    if (ctx.state !== 'suspended') return false;

    // In Chromium, resume() outside a user gesture may return a perpetually
    // pending promise until a future click. Bound the wait so pre-click
    // notifications never queue up and burst together later.
    return Promise.race([
      unlock(),
      wait(resumeTimeoutMs).then(() => false),
    ]);
  };

  const armUnlockOnFirstGesture = (): (() => void) => {
    // Eagerly connect BroadcastChannel so cross-tab claims are observed early
    ensureChannel();

    const target = getEventTarget();
    if (!target) return () => {};

    let disposed = false;

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      target.removeEventListener('pointerdown', handleGesture);
      target.removeEventListener('keydown', handleGesture);
    };

    const handleGesture = () => {
      void tryUnlockNonBlocking().then((unlocked) => {
        if (unlocked) {
          cleanup();
        }
      });
    };

    target.addEventListener('pointerdown', handleGesture, { passive: true });
    target.addEventListener('keydown', handleGesture, { passive: true });

    return cleanup;
  };

  const playForNotification = async (
    event: NotificationSoundEvent,
    options: NotificationSoundPlayOptions,
  ): Promise<boolean> => {
    const isEnabled = () =>
      typeof options.enabled === 'function' ? options.enabled() : options.enabled;

    if (!isEnabled()) return false;

    if (!isFreshNotification(event.createdAt, now())) {
      return false;
    }

    ensureChannel();

    if (event.id && rememberedIds.has(event.id)) {
      return false;
    }

    // Give visible tabs immediate priority and spread hidden tabs slightly
    // to reduce simultaneous localStorage read-modify-write races.
    if (!isDocumentVisible() && hiddenTabDelayMs > 0) {
      const jitterMs = Math.floor(random() * DEFAULT_HIDDEN_TAB_JITTER_MS);
      await wait(hiddenTabDelayMs + jitterMs);
    }

    // Re-check mute state after hidden-tab wait in case another tab muted
    if (!isEnabled()) return false;

    // Verify audio can actually play before claiming cross-tab lock, without
    // hanging on Chromium's perpetually pending pre-gesture resume().
    const ready = await tryUnlockNonBlocking();
    if (!ready || !isEnabled()) return false;

    // Re-check freshness after any async waits
    if (!isFreshNotification(event.createdAt, now())) {
      return false;
    }

    const ctx = ensureAudioContext();
    if (!ctx || ctx.state !== 'running') return false;

    if (!tryClaimNotification(event.id, now())) {
      return false;
    }

    return synthesizeChime(ctx);
  };

  return {
    armUnlockOnFirstGesture,
    unlock,
    playForNotification,
  };
}

export const notificationSound = createNotificationSoundEngine();
