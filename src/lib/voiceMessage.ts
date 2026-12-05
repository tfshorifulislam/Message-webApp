export const VOICE_MAX_DURATION_SECONDS = 300;
export const VOICE_DEFAULT_BAR_COUNT = 28;

const PREFERRED_VOICE_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/aac",
] as const;

export function formatVoiceDuration(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return "0:00";
  }
  const totalSeconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function pickSupportedVoiceMimeType(
  isTypeSupported?: (mimeType: string) => boolean
): string | null {
  const checker =
    isTypeSupported ??
    (typeof MediaRecorder !== "undefined" &&
    typeof MediaRecorder.isTypeSupported === "function"
      ? (mime: string) => MediaRecorder.isTypeSupported(mime)
      : null);

  if (!checker) {
    return null;
  }

  for (const candidate of PREFERRED_VOICE_MIME_TYPES) {
    try {
      if (checker(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore probe error
    }
  }

  return null;
}

export function downsampleWaveform(
  samples: number[],
  targetBars = VOICE_DEFAULT_BAR_COUNT
): number[] {
  const count = Math.max(8, targetBars);
  if (samples.length === 0) {
    return Array.from({ length: count }, (_, idx) =>
      Math.round((0.25 + ((idx * 37) % 55) / 100) * 100) / 100
    );
  }

  const out: number[] = [];
  const step = samples.length / count;
  for (let i = 0; i < count; i += 1) {
    const start = Math.floor(i * step);
    const end = Math.max(start + 1, Math.floor((i + 1) * step));
    let peak = 0;
    for (let j = start; j < end && j < samples.length; j += 1) {
      const v = Number(samples[j]);
      if (Number.isFinite(v) && v > peak) {
        peak = v;
      }
    }
    const clamped = Math.min(1, Math.max(0.1, Math.round(peak * 100) / 100));
    out.push(clamped);
  }
  return out;
}

export function buildFallbackWaveform(
  seedId: string,
  targetBars = VOICE_DEFAULT_BAR_COUNT
): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedId.length; i += 1) {
    hash ^= seedId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const out: number[] = [];
  for (let i = 0; i < targetBars; i += 1) {
    hash ^= i + 1;
    hash = Math.imul(hash, 16777619);
    const normalized = ((hash >>> 0) % 75) / 100 + 0.2;
    out.push(Math.min(1, Math.max(0.15, Math.round(normalized * 100) / 100)));
  }
  return out;
}
