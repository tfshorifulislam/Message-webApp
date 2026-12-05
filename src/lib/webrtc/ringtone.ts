import {
  attachWindowGestureListener,
  createDefaultAudioContext,
  spawnChimeVoice,
  type ActiveAudioVoice,
  type AudioContextLike,
} from "../audio/webAudio";

export type {
  AudioContextLike,
  AudioGainParamLike,
  GainNodeLike,
  OscillatorNodeLike,
} from "../audio/webAudio";

export type RingtoneMode = "none" | "outgoing" | "incoming";
export type RingtoneSource = "direct" | "group";

type ToneNote = {
  frequency: number;
  /** Optional relative weight for this voice (defaults to 1). */
  weight?: number;
};

type ToneSegment = {
  offsetMs: number;
  durationMs: number;
  notes: readonly ToneNote[];
  gain: number;
  /** Adds a subtle 2nd harmonic overtone for a warm electric-chime timbre. */
  warmHarmonic?: boolean;
};

type TonePattern = {
  cycleMs: number;
  segments: readonly ToneSegment[];
};

/**
 * Cohesive Callink audio palette in F major 9 (warm, modern electronic chimes).
 * Outgoing ringback uses a calm two-step interval; incoming uses a soft,
 * uplifting melodic phrase with a gentle echo cadence.
 */
const TONE_PATTERNS: Record<Exclude<RingtoneMode, "none">, TonePattern> = {
  outgoing: {
    cycleMs: 3000,
    segments: [
      {
        offsetMs: 0,
        durationMs: 420,
        notes: [
          { frequency: 349.23, weight: 1 }, // F4
          { frequency: 523.25, weight: 0.72 }, // C5
        ],
        gain: 0.045,
        warmHarmonic: true,
      },
      {
        offsetMs: 240,
        durationMs: 680,
        notes: [
          { frequency: 440.0, weight: 0.9 }, // A4
          { frequency: 659.25, weight: 0.7 }, // E5
        ],
        gain: 0.048,
        warmHarmonic: true,
      },
    ],
  },
  incoming: {
    cycleMs: 3200,
    segments: [
      {
        offsetMs: 0,
        durationMs: 320,
        notes: [
          { frequency: 349.23, weight: 0.9 }, // F4
          { frequency: 523.25, weight: 0.65 }, // C5
        ],
        gain: 0.065,
        warmHarmonic: true,
      },
      {
        offsetMs: 150,
        durationMs: 320,
        notes: [{ frequency: 440.0, weight: 1 }], // A4
        gain: 0.065,
        warmHarmonic: true,
      },
      {
        offsetMs: 300,
        durationMs: 380,
        notes: [{ frequency: 523.25, weight: 1 }], // C5
        gain: 0.07,
        warmHarmonic: true,
      },
      {
        offsetMs: 460,
        durationMs: 620,
        notes: [
          { frequency: 783.99, weight: 0.9 }, // G5
          { frequency: 659.25, weight: 0.6 }, // E5
        ],
        gain: 0.065,
        warmHarmonic: true,
      },
      {
        offsetMs: 1220,
        durationMs: 320,
        notes: [
          { frequency: 659.25, weight: 0.9 }, // E5
          { frequency: 440.0, weight: 0.55 }, // A4
        ],
        gain: 0.055,
        warmHarmonic: true,
      },
      {
        offsetMs: 1380,
        durationMs: 340,
        notes: [{ frequency: 523.25, weight: 1 }], // C5
        gain: 0.055,
        warmHarmonic: true,
      },
      {
        offsetMs: 1540,
        durationMs: 680,
        notes: [
          { frequency: 698.46, weight: 0.9 }, // F5
          { frequency: 523.25, weight: 0.6 }, // C5
        ],
        gain: 0.06,
        warmHarmonic: true,
      },
    ],
  },
};

export type RingtoneControllerDeps = {
  createAudioContext?: () => AudioContextLike | null;
  onError?: (error: unknown) => void;
};

/**
 * Coordinates call ringtone (incoming) and ringback (outgoing) audio playback.
 * Uses a single shared AudioContext and source map so concurrent call hooks
 * never produce overlapping or stale audio, while handling autoplay policies.
 */
export class RingtoneController {
  private readonly createAudioContext: () => AudioContextLike | null;
  private readonly onError?: (error: unknown) => void;

  private ctx: AudioContextLike | null = null;
  private sources: Record<RingtoneSource, RingtoneMode> = {
    direct: "none",
    group: "none",
  };
  private activeMode: RingtoneMode = "none";
  private isPlayingCycle = false;
  private playbackToken = 0;

  private cycleTimer: ReturnType<typeof setInterval> | null = null;
  private segmentTimers = new Set<ReturnType<typeof setTimeout>>();
  private activeVoices = new Set<ActiveAudioVoice>();

  private detachActiveUnlock: (() => void) | null = null;
  private passiveUnlockAttached = false;

  constructor(deps: RingtoneControllerDeps = {}) {
    this.createAudioContext =
      deps.createAudioContext ?? createDefaultAudioContext;
    this.onError = deps.onError;
  }

  /**
   * Registers a one-time passive user-gesture listener so the AudioContext is
   * unlocked before an incoming call arrives, avoiding autoplay blocks.
   */
  attachPassiveUnlock(): void {
    if (this.passiveUnlockAttached || typeof window === "undefined") return;
    this.passiveUnlockAttached = true;
    attachWindowGestureListener(() => {
      this.passiveUnlockAttached = false;
      this.unlock();
    });
  }

  /**
   * Attempts to create and resume the AudioContext inside a user gesture.
   * Safe to call from any environment; failures are handled silently.
   */
  unlock(): void {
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
   * Updates the desired ringtone mode for a given call source and syncs
   * playback immediately.
   */
  setSourceState(source: RingtoneSource, mode: RingtoneMode): void {
    if (this.sources[source] === mode) return;
    this.sources[source] = mode;
    this.syncPlayback();
  }

  /** Stops all active ringtone playback and resets all sources to "none". */
  stopAll(): void {
    this.sources.direct = "none";
    this.sources.group = "none";
    this.stopPlayback();
  }

  /** Returns the currently active ringtone mode (useful for diagnostics/tests). */
  getActiveMode(): RingtoneMode {
    return this.activeMode;
  }

  /** Releases AudioContext resources (primarily for tests/teardown). */
  dispose(): void {
    this.stopAll();
    if (this.ctx && typeof this.ctx.close === "function") {
      try {
        void Promise.resolve(this.ctx.close()).catch(() => {});
      } catch {
        // Ignore close errors
      }
    }
    this.ctx = null;
  }

  private resolveTargetMode(): RingtoneMode {
    if (this.sources.direct !== "none") return this.sources.direct;
    return this.sources.group;
  }

  private syncPlayback(): void {
    const targetMode = this.resolveTargetMode();
    if (targetMode === "none") {
      this.stopPlayback();
      return;
    }

    if (this.activeMode === targetMode) {
      return;
    }

    this.startPlayback(targetMode);
  }

  private ensureContext(): AudioContextLike | null {
    if (this.ctx && this.ctx.state !== "closed") {
      return this.ctx;
    }
    this.ctx = this.createAudioContext();
    return this.ctx;
  }

  private startPlayback(mode: Exclude<RingtoneMode, "none">): void {
    this.stopPlayback();
    this.activeMode = mode;
    const token = ++this.playbackToken;

    let ctx: AudioContextLike | null = null;
    try {
      ctx = this.ensureContext();
    } catch (err) {
      this.onError?.(err);
      return;
    }

    if (!ctx) return;

    const beginIfReady = () => {
      if (token !== this.playbackToken || this.activeMode !== mode) return;
      if (this.isPlayingCycle || ctx.state !== "running") return;

      this.isPlayingCycle = true;
      const pattern = TONE_PATTERNS[mode];
      this.playPatternCycle(ctx, pattern, token);
      this.cycleTimer = setInterval(() => {
        if (token !== this.playbackToken || this.activeMode !== mode) return;
        if (ctx.state !== "running") return;
        this.playPatternCycle(ctx, pattern, token);
      }, pattern.cycleMs);
    };

    if (ctx.state === "running") {
      beginIfReady();
      return;
    }

    const waitForGesture = () => {
      if (token !== this.playbackToken || this.activeMode !== mode) return;
      if (this.detachActiveUnlock || typeof window === "undefined") return;

      this.detachActiveUnlock = attachWindowGestureListener(() => {
        this.detachActiveUnlock = null;
        if (token !== this.playbackToken || this.activeMode !== mode) return;
        try {
          void Promise.resolve(ctx.resume())
            .then(() => {
              if (ctx.state === "running") {
                beginIfReady();
              }
            })
            .catch((err) => {
              this.onError?.(err);
            });
        } catch (err) {
          this.onError?.(err);
        }
      });
    };

    try {
      void Promise.resolve(ctx.resume())
        .then(() => {
          if (token !== this.playbackToken || this.activeMode !== mode) return;
          if (ctx.state === "running") {
            beginIfReady();
          } else {
            waitForGesture();
          }
        })
        .catch((err) => {
          this.onError?.(err);
          waitForGesture();
        });
    } catch (err) {
      this.onError?.(err);
      waitForGesture();
    }
  }

  private playPatternCycle(
    ctx: AudioContextLike,
    pattern: TonePattern,
    token: number
  ): void {
    for (const segment of pattern.segments) {
      if (segment.offsetMs === 0) {
        this.playSegment(ctx, segment, token);
        continue;
      }

      const timer = setTimeout(() => {
        this.segmentTimers.delete(timer);
        if (token !== this.playbackToken || ctx.state !== "running") return;
        this.playSegment(ctx, segment, token);
      }, segment.offsetMs);
      this.segmentTimers.add(timer);
    }
  }

  private playSegment(
    ctx: AudioContextLike,
    segment: ToneSegment,
    token: number
  ): void {
    if (token !== this.playbackToken || ctx.state !== "running") return;

    const durationSec = segment.durationMs / 1000;
    const now = ctx.currentTime;

    const trackVoice = (
      frequency: number,
      peakGain: number,
      voiceDurationSec: number
    ) => {
      const voice = spawnChimeVoice({
        ctx,
        frequency,
        peakGain,
        startTime: now,
        durationSec: voiceDurationSec,
        onCleanup: (v) => this.activeVoices.delete(v),
        onError: this.onError,
      });
      if (voice) {
        this.activeVoices.add(voice);
      }
    };

    for (const note of segment.notes) {
      const peakGain = Math.max(0.0005, segment.gain * (note.weight ?? 1));
      trackVoice(note.frequency, peakGain, durationSec);

      if (segment.warmHarmonic) {
        trackVoice(
          note.frequency * 2,
          Math.max(0.0005, peakGain * 0.2),
          durationSec * 0.65
        );
      }
    }
  }

  private detachUnlockListeners(): void {
    if (this.detachActiveUnlock) {
      this.detachActiveUnlock();
      this.detachActiveUnlock = null;
    }
  }

  private stopPlayback(): void {
    this.playbackToken += 1;
    this.activeMode = "none";
    this.isPlayingCycle = false;

    if (this.cycleTimer) {
      clearInterval(this.cycleTimer);
      this.cycleTimer = null;
    }

    for (const timer of this.segmentTimers) {
      clearTimeout(timer);
    }
    this.segmentTimers.clear();

    this.detachUnlockListeners();

    for (const voice of Array.from(this.activeVoices)) {
      voice.stop();
    }
    this.activeVoices.clear();
  }
}

export const ringtoneController = new RingtoneController();
