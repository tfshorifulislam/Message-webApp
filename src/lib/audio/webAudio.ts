export interface AudioGainParamLike {
  setValueAtTime(value: number, startTime: number): void;
  linearRampToValueAtTime(value: number, endTime: number): void;
  exponentialRampToValueAtTime?(value: number, endTime: number): void;
  cancelScheduledValues(cancelTime: number): void;
}

export interface GainNodeLike {
  gain: AudioGainParamLike;
  connect(destination: unknown): void;
  disconnect(): void;
}

export interface OscillatorNodeLike {
  type: OscillatorType;
  frequency: { setValueAtTime(value: number, startTime: number): void };
  onended: (() => void) | null;
  connect(destination: unknown): void;
  start(when?: number): void;
  stop(when?: number): void;
  disconnect(): void;
}

export interface AudioContextLike {
  readonly state: AudioContextState | string;
  readonly currentTime: number;
  readonly destination: unknown;
  resume(): Promise<void>;
  close?(): Promise<void>;
  createOscillator(): OscillatorNodeLike;
  createGain(): GainNodeLike;
}

export type ActiveAudioVoice = {
  stop: () => void;
};

export const AUDIO_GESTURE_EVENTS = [
  "pointerdown",
  "keydown",
  "touchstart",
  "click",
] as const;

export function createDefaultAudioContext(): AudioContextLike | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor() as unknown as AudioContextLike;
  } catch {
    return null;
  }
}

export function attachWindowGestureListener(
  callback: () => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => {
    detach();
    callback();
  };
  const detach = () => {
    for (const evt of AUDIO_GESTURE_EVENTS) {
      window.removeEventListener(evt, handler, true);
    }
  };
  for (const evt of AUDIO_GESTURE_EVENTS) {
    window.addEventListener(evt, handler, { capture: true, passive: true });
  }
  return detach;
}

/**
 * Spawns a single smooth sine chime voice with a click-free attack and
 * exponential decay envelope, returning an immediate-stop handle.
 */
export function spawnChimeVoice(input: {
  ctx: AudioContextLike;
  frequency: number;
  peakGain: number;
  startTime: number;
  durationSec: number;
  attackCapSec?: number;
  onCleanup?: (voice: ActiveAudioVoice) => void;
  onError?: (error: unknown) => void;
}): ActiveAudioVoice | null {
  const {
    ctx,
    frequency,
    peakGain,
    startTime,
    durationSec,
    attackCapSec = 0.018,
    onCleanup,
    onError,
  } = input;

  const attackSec = Math.min(attackCapSec, durationSec * 0.15);
  const stopAt = startTime + durationSec;

  try {
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(frequency, startTime);

    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.linearRampToValueAtTime(peakGain, startTime + attackSec);
    if (typeof gainNode.gain.exponentialRampToValueAtTime === "function") {
      gainNode.gain.exponentialRampToValueAtTime(0.0001, stopAt);
    } else {
      gainNode.gain.linearRampToValueAtTime(0.0001, stopAt);
    }

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    let stopped = false;
    const voice: ActiveAudioVoice = {
      stop: () => {
        if (stopped) return;
        stopped = true;
        onCleanup?.(voice);
        try {
          const t = ctx.currentTime;
          gainNode.gain.cancelScheduledValues(t);
          gainNode.gain.setValueAtTime(0, t);
        } catch {
          // Ignore gain cleanup errors
        }
        try {
          osc.stop();
        } catch {
          // Ignore if already stopped
        }
        try {
          osc.disconnect();
          gainNode.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      },
    };

    osc.onended = () => {
      if (stopped) return;
      stopped = true;
      onCleanup?.(voice);
      try {
        osc.disconnect();
        gainNode.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };

    osc.start(startTime);
    osc.stop(stopAt + 0.02);
    return voice;
  } catch (err) {
    onError?.(err);
    return null;
  }
}
