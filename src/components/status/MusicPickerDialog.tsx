"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Flame,
  Loader2,
  Music2,
  Pause,
  Play,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { listMusicTracks } from "@/lib/api";
import type {
  MusicLanguage,
  MusicTrack,
  StatusMusicSelection,
} from "@/types/chat";
import { cn } from "@/lib/utils";

const LANGUAGES: Array<"All" | MusicLanguage> = [
  "All",
  "Bangla",
  "Hindi",
  "English",
];
const SEGMENT_LENGTHS = [15, 20, 25, 30] as const;

function formatMmSs(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

type MusicPickerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSelection?: StatusMusicSelection | null;
  onSelectMusic: (selection: StatusMusicSelection) => void;
};

export default function MusicPickerDialog({
  open,
  onOpenChange,
  initialSelection = null,
  onSelectMusic,
}: MusicPickerDialogProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [language, setLanguage] = useState<"All" | MusicLanguage>("All");
  const [genre, setGenre] = useState("");
  const [mood, setMood] = useState("");
  const [onlyTrending, setOnlyTrending] = useState(false);

  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [availableGenres, setAvailableGenres] = useState<string[]>([]);
  const [availableMoods, setAvailableMoods] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedTrack, setSelectedTrack] = useState<MusicTrack | null>(
    initialSelection?.track ?? null
  );
  const [startSeconds, setStartSeconds] = useState<number>(
    initialSelection?.startSeconds ?? 0
  );
  const [segmentDuration, setSegmentDuration] = useState<number>(() => {
    if (initialSelection) {
      const len = initialSelection.endSeconds - initialSelection.startSeconds;
      if (len >= 15 && len <= 30) return len;
    }
    return 30;
  });

  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const segmentBoundsRef = useRef<{ start: number; end: number } | null>(null);

  const stopPreview = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    segmentBoundsRef.current = null;
    setPreviewingId(null);
  }, []);

  useEffect(() => {
    if (!open) {
      stopPreview();
      return;
    }
    if (initialSelection) {
      setSelectedTrack(initialSelection.track);
      setStartSeconds(initialSelection.startSeconds);
      const len = initialSelection.endSeconds - initialSelection.startSeconds;
      setSegmentDuration(Math.max(15, Math.min(30, len)));
    }
  }, [initialSelection, open, stopPreview]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = "";
        audioRef.current = null;
      }
    };
  }, []);

  const fetchTracks = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setError(null);
    try {
      const res = await listMusicTracks({
        q: searchQuery.trim() || undefined,
        language: language === "All" ? undefined : language,
        genre: genre || undefined,
        mood: mood || undefined,
        trending: onlyTrending || undefined,
      });
      setTracks(res.items);
      if (res.filters.genres.length > 0) setAvailableGenres(res.filters.genres);
      if (res.filters.moods.length > 0) setAvailableMoods(res.filters.moods);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load music library"
      );
    } finally {
      setLoading(false);
    }
  }, [genre, language, mood, onlyTrending, open, searchQuery]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      void fetchTracks();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchTracks, open]);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = "metadata";
      audio.addEventListener("timeupdate", () => {
        const bounds = segmentBoundsRef.current;
        if (bounds && audio.currentTime >= bounds.end) {
          audio.currentTime = bounds.start;
        }
      });
      audio.addEventListener("ended", () => {
        setPreviewingId(null);
      });
      audioRef.current = audio;
    }
    return audioRef.current;
  }, []);

  const togglePreviewTrack = (track: MusicTrack, segmentOnly = false) => {
    const audio = ensureAudio();
    if (previewingId === track.id && !segmentOnly) {
      stopPreview();
      return;
    }
    if (audio.src !== track.audioUrl) {
      audio.src = track.audioUrl;
    }
    if (segmentOnly) {
      const effectiveLen = Math.min(segmentDuration, track.durationSeconds);
      const maxStart = Math.max(0, track.durationSeconds - effectiveLen);
      const clampedStart = Math.min(startSeconds, maxStart);
      segmentBoundsRef.current = {
        start: clampedStart,
        end: Math.min(track.durationSeconds, clampedStart + effectiveLen),
      };
      audio.currentTime = clampedStart;
    } else {
      segmentBoundsRef.current = null;
      audio.currentTime = 0;
    }
    setPreviewingId(track.id);
    void audio.play().catch(() => {
      setPreviewingId(null);
    });
  };

  const handleSelectTrackRow = (track: MusicTrack) => {
    setSelectedTrack(track);
    const effectiveLen = Math.min(segmentDuration, track.durationSeconds);
    const maxStart = Math.max(0, track.durationSeconds - effectiveLen);
    setStartSeconds((prev) => Math.min(prev, maxStart));
  };

  const effectiveSegmentLen = selectedTrack
    ? Math.min(segmentDuration, selectedTrack.durationSeconds)
    : segmentDuration;
  const maxStartSeconds = selectedTrack
    ? Math.max(0, selectedTrack.durationSeconds - effectiveSegmentLen)
    : 0;
  const clampedStart = Math.min(startSeconds, maxStartSeconds);
  const clampedEnd = selectedTrack
    ? Math.min(selectedTrack.durationSeconds, clampedStart + effectiveSegmentLen)
    : clampedStart + effectiveSegmentLen;

  const handleConfirm = () => {
    if (!selectedTrack) return;
    stopPreview();
    onSelectMusic({
      trackId: selectedTrack.id,
      startSeconds: clampedStart,
      endSeconds: clampedEnd,
      track: selectedTrack,
    });
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) stopPreview();
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[88vh] max-w-xl flex-col gap-3 overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Music2 className="size-4 text-primary" />
            Callink Music Library
          </DialogTitle>
          <DialogDescription>
            Choose a licensed track and select a 15–30 second clip for your
            Status.
          </DialogDescription>
        </DialogHeader>

        {/* Search & Trending */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search songs or artists..."
              className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <Button
            type="button"
            variant={onlyTrending ? "default" : "outline"}
            size="sm"
            onClick={() => setOnlyTrending((prev) => !prev)}
            className="h-9 shrink-0 cursor-pointer gap-1.5 rounded-xl px-3 text-xs"
          >
            <Flame className="size-3.5" />
            Trending
          </Button>
        </div>

        {/* Language, Genre & Mood Filters */}
        <div className="flex flex-wrap items-center gap-1.5">
          {LANGUAGES.map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => setLanguage(lang)}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors",
                language === lang
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              )}
            >
              {lang}
            </button>
          ))}

          {availableGenres.length > 0 && (
            <select
              aria-label="Filter by genre"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="h-7 rounded-full border border-border bg-background px-2.5 text-xs text-foreground outline-none"
            >
              <option value="">All Genres</option>
              {availableGenres.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          )}

          {availableMoods.length > 0 && (
            <select
              aria-label="Filter by mood"
              value={mood}
              onChange={(e) => setMood(e.target.value)}
              className="h-7 rounded-full border border-border bg-background px-2.5 text-xs text-foreground outline-none"
            >
              <option value="">All Moods</option>
              {availableMoods.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Track List */}
        <div className="custom-scrollbar min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-xs text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin" />
              Loading tracks...
            </div>
          ) : error ? (
            <p className="py-8 text-center text-xs text-destructive">{error}</p>
          ) : tracks.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              No matching tracks found.
            </p>
          ) : (
            tracks.map((track) => {
              const isSelected = selectedTrack?.id === track.id;
              const isPlaying = previewingId === track.id;
              return (
                <div
                  key={track.id}
                  onClick={() => handleSelectTrackRow(track)}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors",
                    isSelected
                      ? "border-primary/60 bg-primary/10"
                      : "border-border/60 bg-card hover:bg-muted/50"
                  )}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePreviewTrack(track, false);
                    }}
                    aria-label={isPlaying ? `Pause ${track.title}` : `Preview ${track.title}`}
                    className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary/15 text-primary transition-colors hover:bg-primary/25"
                  >
                    {isPlaying ? (
                      <Pause className="size-4" />
                    ) : (
                      <Play className="ml-0.5 size-4" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {track.title}
                      </p>
                      {track.isTrending && (
                        <Flame className="size-3.5 shrink-0 text-amber-500" />
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {track.artist} · {track.language} · {track.genre} ·{" "}
                      {track.mood}
                    </p>
                    <p className="mt-0.5 truncate text-[10px] text-muted-foreground/80">
                      {track.licenseType} · {track.source} ·{" "}
                      {formatMmSs(track.durationSeconds)}
                    </p>
                  </div>

                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full border",
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border"
                    )}
                  >
                    {isSelected && <Check className="size-3" />}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {/* 15-30s Segment Selector */}
        {selectedTrack && (
          <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-foreground">
                  Selected: {selectedTrack.title} — {selectedTrack.artist}
                </p>
                <p className="text-[11px] tabular-nums text-muted-foreground">
                  Clip: {formatMmSs(clampedStart)} – {formatMmSs(clampedEnd)} (
                  {clampedEnd - clampedStart}s)
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => togglePreviewTrack(selectedTrack, true)}
                className="h-7 shrink-0 cursor-pointer rounded-full px-2.5 text-[11px]"
              >
                <Play className="mr-1 size-3" />
                Preview Clip
              </Button>
            </div>

            <div className="flex items-center gap-3">
              <span className="shrink-0 text-[11px] text-muted-foreground">
                Start
              </span>
              <input
                type="range"
                min={0}
                max={maxStartSeconds}
                step={1}
                value={clampedStart}
                onChange={(e) => setStartSeconds(Number(e.target.value))}
                className="h-1.5 flex-1 cursor-pointer accent-primary"
              />
              <div className="flex shrink-0 items-center gap-1">
                {SEGMENT_LENGTHS.map((len) => {
                  const disabled = len > selectedTrack.durationSeconds;
                  return (
                    <button
                      key={len}
                      type="button"
                      disabled={disabled}
                      onClick={() => setSegmentDuration(len)}
                      className={cn(
                        "cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-40",
                        segmentDuration === len
                          ? "bg-primary text-primary-foreground"
                          : "bg-background text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {len}s
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              stopPreview();
              onOpenChange(false);
            }}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!selectedTrack}
            onClick={handleConfirm}
          >
            Use Music
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
