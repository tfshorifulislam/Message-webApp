"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Mic, Pause, Play } from "lucide-react";
import { fetchVoiceAudioObjectUrl } from "@/lib/api";
import {
  buildFallbackWaveform,
  formatVoiceDuration,
} from "@/lib/voiceMessage";
import { cn } from "@/lib/utils";

const VOICE_PLAY_EVENT = "callink:voice-play";
const PLAYBACK_RATES = [1, 1.5, 2] as const;

type VoiceMessagePlayerProps = {
  messageId: string;
  voiceUrl?: string | null;
  localAudioUrl?: string;
  durationMs: number;
  waveform?: number[];
  isMine: boolean;
  isSending?: boolean;
};

export default function VoiceMessagePlayer({
  messageId,
  voiceUrl,
  localAudioUrl,
  durationMs,
  waveform,
  isMine,
  isSending = false,
}: VoiceMessagePlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentMs, setCurrentMs] = useState(0);
  const [detectedDurationMs, setDetectedDurationMs] = useState(0);
  const [rateIndex, setRateIndex] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const resolvedSrcRef = useRef<string | null>(localAudioUrl ?? null);

  useEffect(() => {
    if (localAudioUrl) {
      resolvedSrcRef.current = localAudioUrl;
    }
  }, [localAudioUrl]);

  const bars = useMemo(() => {
    if (waveform && waveform.length > 0) {
      return waveform;
    }
    return buildFallbackWaveform(messageId);
  }, [messageId, waveform]);

  const baseDurationMs = durationMs > 0 ? durationMs : detectedDurationMs;
  const effectiveDurationMs = Math.max(baseDurationMs, currentMs, 100);
  const progressRatio = Math.min(1, Math.max(0, currentMs / effectiveDurationMs));
  const playbackRate = PLAYBACK_RATES[rateIndex] ?? 1;

  useEffect(() => {
    const handleOtherPlay = (event: Event) => {
      const custom = event as CustomEvent<string>;
      if (custom.detail !== messageId && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
    };

    window.addEventListener(VOICE_PLAY_EVENT, handleOtherPlay);
    return () => {
      window.removeEventListener(VOICE_PLAY_EVENT, handleOtherPlay);
    };
  }, [messageId]);

  useEffect(() => {
    return () => {
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const ensureAudioElement = async (): Promise<HTMLAudioElement> => {
    let src = localAudioUrl || resolvedSrcRef.current;
    if (!src && voiceUrl) {
      src = await fetchVoiceAudioObjectUrl(voiceUrl);
      resolvedSrcRef.current = src;
    }
    if (!src) {
      throw new Error("Voice audio unavailable");
    }

    if (audioRef.current && audioRef.current.src === src) {
      return audioRef.current;
    }

    if (audioRef.current) {
      audioRef.current.pause();
    }

    const audio = new Audio(src);
    audio.preload = "metadata";
    audio.playbackRate = playbackRate;

    audio.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDetectedDurationMs(Math.round(audio.duration * 1000));
      }
    });

    audio.addEventListener("timeupdate", () => {
      setCurrentMs(Math.round(audio.currentTime * 1000));
    });

    audio.addEventListener("play", () => {
      setIsPlaying(true);
    });

    audio.addEventListener("pause", () => {
      setIsPlaying(false);
    });

    audio.addEventListener("ended", () => {
      setIsPlaying(false);
      setCurrentMs(0);
      audio.currentTime = 0;
    });

    audio.addEventListener("error", () => {
      setIsPlaying(false);
      setLoadError("Unable to play voice message");
    });

    audioRef.current = audio;
    return audio;
  };

  const handleTogglePlay = async () => {
    if (isLoadingAudio) return;

    if (isPlaying && audioRef.current) {
      audioRef.current.pause();
      return;
    }

    setLoadError(null);
    setIsLoadingAudio(true);
    try {
      const audio = await ensureAudioElement();
      audio.playbackRate = playbackRate;
      window.dispatchEvent(
        new CustomEvent<string>(VOICE_PLAY_EVENT, { detail: messageId })
      );
      await audio.play();
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Unable to play voice message"
      );
      setIsPlaying(false);
    } finally {
      setIsLoadingAudio(false);
    }
  };

  const handleSeek = async (nextMs: number) => {
    const clampedMs = Math.min(effectiveDurationMs, Math.max(0, nextMs));
    setCurrentMs(clampedMs);
    try {
      const audio = await ensureAudioElement();
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        audio.currentTime = Math.min(audio.duration, clampedMs / 1000);
      } else {
        audio.currentTime = clampedMs / 1000;
      }
    } catch {
      // Ignore seek error until playback starts
    }
  };

  const handleCycleRate = () => {
    const nextIndex = (rateIndex + 1) % PLAYBACK_RATES.length;
    setRateIndex(nextIndex);
    if (audioRef.current) {
      audioRef.current.playbackRate = PLAYBACK_RATES[nextIndex] ?? 1;
    }
  };

  const displayedTimeMs =
    isPlaying || currentMs > 0 ? currentMs : Math.max(0, baseDurationMs);

  return (
    <div className="flex w-[228px] max-w-full flex-col gap-1.5 sm:w-[258px]">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleTogglePlay()}
          disabled={isLoadingAudio || (!voiceUrl && !localAudioUrl)}
          aria-label={isPlaying ? "Pause voice message" : "Play voice message"}
          className={cn(
            "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-60",
            isMine
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-primary/15 text-foreground hover:bg-primary/25 dark:bg-white/15"
          )}
        >
          {isLoadingAudio || isSending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="size-4 fill-current" />
          ) : (
            <Play className="ml-0.5 size-4 fill-current" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="relative flex h-7 items-center gap-[2px]">
            {bars.map((peak, index) => {
              const barRatio = (index + 1) / bars.length;
              const filled = progressRatio >= barRatio - 1 / bars.length / 2;
              return (
                <span
                  key={index}
                  style={{ height: `${Math.round(Math.max(0.14, peak) * 24)}px` }}
                  className={cn(
                    "min-w-[2px] flex-1 rounded-full transition-colors",
                    filled
                      ? isMine
                        ? "bg-foreground dark:bg-white"
                        : "bg-primary"
                      : isMine
                        ? "bg-foreground/25 dark:bg-white/25"
                        : "bg-muted-foreground/30"
                  )}
                />
              );
            })}

            <input
              type="range"
              min={0}
              max={effectiveDurationMs}
              step={50}
              value={Math.min(currentMs, effectiveDurationMs)}
              onChange={(e) => void handleSeek(Number(e.target.value))}
              aria-label="Seek voice message"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>

          <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] font-medium tabular-nums">
            <span
              className={cn(
                "flex items-center gap-1",
                isMine
                  ? "text-bubble-out-foreground/75"
                  : "text-muted-foreground"
              )}
            >
              <Mic className="size-2.5" />
              {formatVoiceDuration(displayedTimeMs)}
            </span>

            <button
              type="button"
              onClick={handleCycleRate}
              aria-label={`Playback speed ${playbackRate}x`}
              className={cn(
                "cursor-pointer rounded-full px-1.5 py-0.5 text-[10px] font-semibold transition-colors",
                isMine
                  ? "bg-black/10 text-bubble-out-foreground hover:bg-black/15 dark:bg-white/15 dark:hover:bg-white/25"
                  : "bg-muted text-foreground/80 hover:bg-muted/80"
              )}
            >
              {playbackRate}x
            </button>
          </div>
        </div>
      </div>

      {loadError && (
        <p className="text-[10px] text-destructive">{loadError}</p>
      )}
    </div>
  );
}
