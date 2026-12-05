import {
  attachWindowGestureListener,
  createDefaultAudioContext,
  spawnChimeVoice,
  type AudioContextLike,
} from "./webAudio";

export type MessageSoundKind = "incoming" | "outgoing";

type SoundNoteSpec = {
  offsetSec: number;
  durationSec: number;
  frequency: number;
  gain: number;
  harmonicRatio?: number;
};

/**
 * Short, soft, non-intrusive electronic chimes tuned in F major 9 to match
 * Callink's call audio palette while keeping incoming and outgoing distinct.
 */
const MESSAGE_SOUNDS: Record<MessageSoundKind, readonly SoundNoteSpec[]> = {
  // Soft two-note ascending bubble chime (~230ms total)
  incoming: [
    {
      offsetSec: 0,
      durationSec: 0.115,
      frequency: 523.25, // C5
      gain: 0.055,
      harmonicRatio: 0.16,
    },
    {
      offsetSec: 0.075,
      durationSec: 0.165,
      frequency: 783.99, // G5
      gain: 0.06,
      harmonicRatio: 0.16,
    },
  ],
  // Featherlight, brief confirmation pop (~100ms total)
  outgoing: [
    {
      offsetSec: 0,
      durationSec: 0.095,
      frequency: 698.46, // F5
      gain: 0.036,
      harmonicRatio: 0.1,
    },
    {
      offsetSec: 0,
      durationSec: 0.08,
      frequency: 523.25, // C5 subtle body
      gain: 0.016,
    },
  ],
};

export const NOTIFICATION_SOUND_STORAGE_KEY = "callink-notification-sounds-muted";

const COOLDOWN_MS: Record<MessageSoundKind, number> = {
  incoming: 140,
  outgoing: 80,
};

const MAX_SEEN_IDS = 300;

export type NotificationSoundStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type NotificationSoundControllerDeps = {
  createAudioContext?: () => AudioContextLike | null;
  storage?: NotificationSoundStorage | null;
  nowMs?: () => number;
  onError?: (error: unknown) => void;
};

function getDefaultStorage(): NotificationSoundStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Manages short message notification sounds (incoming/outgoing), per-message
 * deduplication, burst cooldown, autoplay unlocking, and persisted mute state.
 */
export class NotificationSoundController {
  private readonly createAudioContext: () => AudioContextLike | null;
  private readonly storage: NotificationSoundStorage | null;
  private readonly nowMs: () => number;
  private readonly onError?: (error: unknown) => void;

  private ctx: AudioContextLike | null = null;
  private muted = false;
  private storageSynced = false;
  private listeners = new Set<() => void>();
  private passiveUnlockAttached = false;

  private seenMessageIds = new Set<string>();
  private lastPlayedAt: Record<MessageSoundKind, number> = {
    incoming: -Infinity,
    outgoing: -Infinity,
  };

  constructor(deps: NotificationSoundControllerDeps = {}) {
    this.createAudioContext =
      deps.createAudioContext ?? createDefaultAudioContext;
    this.storage =
      deps.storage === undefined ? getDefaultStorage() : deps.storage;
    this.nowMs = deps.nowMs ?? (() => Date.now());
    this.onError = deps.onError;
  }

  /** Reads the persisted mute setting from storage (call once after mount). */
  syncFromStorage(): boolean {
    if (this.storageSynced) return this.muted;
    this.storageSynced = true;
    try {
      const stored = this.storage?.getItem(NOTIFICATION_SOUND_STORAGE_KEY);
      const nextMuted = stored === "true";
      if (nextMuted !== this.muted) {
        this.muted = nextMuted;
        this.emitChange();
      }
    } catch {
      // Ignore storage read errors (private mode / blocked storage)
    }
    return this.muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.storageSynced = true;
    if (this.muted === muted) return;
    this.muted = muted;
    try {
      this.storage?.setItem(NOTIFICATION_SOUND_STORAGE_KEY, String(muted));
    } catch {
      // Ignore storage write errors
    }
    this.emitChange();
  }

  toggleMuted(): boolean {
    const next = !this.muted;
    this.setMuted(next);
    return next;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Registers a passive one-time gesture listener so the AudioContext is
   * unlocked cleanly inside the user's first interaction.
   */
  attachPassiveUnlock(): void {
    if (this.passiveUnlockAttached || typeof window === "undefined") return;
    this.passiveUnlockAttached = true;
    attachWindowGestureListener(() => {
      this.passiveUnlockAttached = false;
      this.unlock();
    });
  }

  /** Unlocks/resumes the AudioContext inside a user-initiated action. */
  unlock(): void {
    if (this.muted) return;
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      if (ctx.state === "suspended") {
        void Promise.resolve(ctx.resume()).catch((err) => {
          this.onError?.(err);
        });
      }
    } catch (err) {
      this.onError?.(err);
    }
  }

  /**
   * Records a message ID without playing sound (e.g. for history loads or
   * optimistic self-messages) so later updates/re-deliveries stay silent.
   */
  markSeen(messageId?: string | null, kind: MessageSoundKind = "incoming"): void {
    if (!messageId) return;
    this.rememberId(`${kind}:${messageId}`);
  }

  playIncoming(messageId?: string | null): void {
    this.play("incoming", messageId);
  }

  playOutgoing(messageId?: string | null): void {
    this.play("outgoing", messageId);
  }

  dispose(): void {
    this.seenMessageIds.clear();
    if (this.ctx && typeof this.ctx.close === "function") {
      try {
        void Promise.resolve(this.ctx.close()).catch(() => {});
      } catch {
        // Ignore close errors
      }
    }
    this.ctx = null;
  }

  private play(kind: MessageSoundKind, messageId?: string | null): void {
    this.syncFromStorage();
    if (this.muted) return;

    if (messageId) {
      const dedupKey = `${kind}:${messageId}`;
      if (this.seenMessageIds.has(dedupKey)) return;
      this.rememberId(dedupKey);
    }

    const now = this.nowMs();
    if (now - this.lastPlayedAt[kind] < COOLDOWN_MS[kind]) {
      return;
    }

    let ctx: AudioContextLike | null = null;
    try {
      ctx = this.ensureContext();
    } catch (err) {
      this.onError?.(err);
      return;
    }
    if (!ctx) return;

    if (ctx.state === "running") {
      this.lastPlayedAt[kind] = now;
      this.scheduleNotes(ctx, MESSAGE_SOUNDS[kind]);
      return;
    }

    // Attempt resume only once for this event; if browser blocks autoplay
    // because no user gesture has occurred yet, drop silently instead of
    // queueing stale chimes for later.
    try {
      void Promise.resolve(ctx.resume())
        .then(() => {
          if (this.muted || ctx.state !== "running") return;
          const resumedAt = this.nowMs();
          if (resumedAt - this.lastPlayedAt[kind] < COOLDOWN_MS[kind]) {
            return;
          }
          this.lastPlayedAt[kind] = resumedAt;
          this.scheduleNotes(ctx, MESSAGE_SOUNDS[kind]);
        })
        .catch((err) => {
          this.onError?.(err);
        });
    } catch (err) {
      this.onError?.(err);
    }
  }

  private scheduleNotes(
    ctx: AudioContextLike,
    notes: readonly SoundNoteSpec[]
  ): void {
    const baseTime = ctx.currentTime;
    for (const note of notes) {
      const startTime = baseTime + note.offsetSec;
      spawnChimeVoice({
        ctx,
        frequency: note.frequency,
        peakGain: note.gain,
        startTime,
        durationSec: note.durationSec,
        attackCapSec: 0.01,
        onError: this.onError,
      });

      if (note.harmonicRatio) {
        spawnChimeVoice({
          ctx,
          frequency: note.frequency * 2,
          peakGain: Math.max(0.0005, note.gain * note.harmonicRatio),
          startTime,
          durationSec: note.durationSec * 0.6,
          attackCapSec: 0.008,
          onError: this.onError,
        });
      }
    }
  }

  private rememberId(id: string): void {
    this.seenMessageIds.add(id);
    if (this.seenMessageIds.size > MAX_SEEN_IDS) {
      const oldest = this.seenMessageIds.values().next().value;
      if (oldest) {
        this.seenMessageIds.delete(oldest);
      }
    }
  }

  private ensureContext(): AudioContextLike | null {
    if (this.ctx && this.ctx.state !== "closed") {
      return this.ctx;
    }
    this.ctx = this.createAudioContext();
    return this.ctx;
  }

  private emitChange(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const notificationSounds = new NotificationSoundController();
