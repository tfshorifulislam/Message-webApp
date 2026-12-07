"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AlertCircle, CheckCircle2, Loader2, RotateCcw, X } from "lucide-react";
import { createVideoStatus } from "@/lib/api/statuses.api";
import type { StatusItem, VideoStatusQuota } from "@/types/chat";
import {
  MAX_OPTIMIZED_VIDEO_BYTES,
  optimizeVideoStatusForUpload,
} from "@/lib/videoCompression";
import { cn } from "@/lib/utils";

export type VideoStatusUploadInput = {
  file: File;
  durationSeconds: number;
  width: number;
  height: number;
  caption?: string;
  musicTrackId?: string;
  musicStartSeconds?: number;
  musicEndSeconds?: number;
};

export type VideoUploadPhase =
  | "idle"
  | "optimizing"
  | "uploading"
  | "success"
  | "error"
  | "cancelled";

export type CompletedVideoStatusUpload = {
  jobId: string;
  status: StatusItem;
  quota: VideoStatusQuota;
};

type ActiveJob = {
  jobId: string;
  input: VideoStatusUploadInput;
  optimizedFile: File | null;
  completedStatusId: string | null;
};

type VideoStatusUploadContextValue = {
  phase: VideoUploadPhase;
  progress: number;
  stageLabel: string;
  errorMessage: string | null;
  isBusy: boolean;
  lastCompleted: CompletedVideoStatusUpload | null;
  startVideoUpload: (input: VideoStatusUploadInput) => {
    started: boolean;
    reason?: string;
  };
  retryVideoUpload: () => void;
  cancelVideoUpload: () => void;
  dismissToast: () => void;
};

const VideoStatusUploadContext =
  createContext<VideoStatusUploadContextValue | null>(null);

export function useVideoStatusUpload() {
  const ctx = useContext(VideoStatusUploadContext);
  if (!ctx) {
    throw new Error(
      "useVideoStatusUpload must be used within VideoStatusUploadProvider"
    );
  }
  return ctx;
}

export function VideoStatusUploadProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [phase, setPhase] = useState<VideoUploadPhase>("idle");
  const [progress, setProgress] = useState(0);
  const [stageLabel, setStageLabel] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [lastCompleted, setLastCompleted] =
    useState<CompletedVideoStatusUpload | null>(null);

  const inFlightRef = useRef(false);
  const jobRef = useRef<ActiveJob | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearDismissTimer = useCallback(() => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const scheduleAutoDismiss = useCallback(
    (delayMs: number) => {
      clearDismissTimer();
      dismissTimerRef.current = setTimeout(() => {
        if (!inFlightRef.current) {
          setPhase("idle");
          setProgress(0);
          setStageLabel("");
          setErrorMessage(null);
        }
      }, delayMs);
    },
    [clearDismissTimer]
  );

  useEffect(() => {
    return () => {
      clearDismissTimer();
    };
  }, [clearDismissTimer]);

  const runJob = useCallback(
    async (job: ActiveJob) => {
      if (inFlightRef.current || job.completedStatusId) return;

      inFlightRef.current = true;
      clearDismissTimer();

      const controller = new AbortController();
      abortControllerRef.current = controller;

      setFileName(job.input.file.name || "status-video.mp4");
      setErrorMessage(null);

      try {
        const needsOptimization =
          job.input.file.size > MAX_OPTIMIZED_VIDEO_BYTES;
        let uploadFile = job.optimizedFile ?? job.input.file;

        if (needsOptimization && !job.optimizedFile) {
          setPhase("optimizing");
          setProgress(2);
          setStageLabel("Loading video optimizer...");

          uploadFile = await optimizeVideoStatusForUpload({
            file: job.input.file,
            durationSeconds: job.input.durationSeconds,
            width: job.input.width,
            height: job.input.height,
            signal: controller.signal,
            onProgress: (pct, stage) => {
              if (controller.signal.aborted) return;
              setPhase("optimizing");
              setProgress(Math.max(2, Math.round(pct * 0.5)));
              setStageLabel(stage);
            },
          });

          job.optimizedFile = uploadFile;
        }

        if (controller.signal.aborted) {
          throw new DOMException("Video upload cancelled", "AbortError");
        }

        setPhase("uploading");
        setProgress(needsOptimization ? 52 : 5);
        setStageLabel("Uploading video...");

        const result = await createVideoStatus(
          {
            file: uploadFile,
            durationSeconds: job.input.durationSeconds,
            width: job.input.width,
            height: job.input.height,
            caption: job.input.caption,
            musicTrackId: job.input.musicTrackId,
            musicStartSeconds: job.input.musicStartSeconds,
            musicEndSeconds: job.input.musicEndSeconds,
          },
          (pct) => {
            if (controller.signal.aborted) return;
            const mapped = needsOptimization
              ? 50 + Math.round(pct * 0.5)
              : pct;
            setProgress(mapped);
            if (pct >= 95) {
              setStageLabel("Saving Video Status...");
            }
          },
          controller.signal
        );

        job.completedStatusId = result.status.id;
        job.optimizedFile = null;

        setLastCompleted({
          jobId: job.jobId,
          status: result.status,
          quota: result.quota,
        });
        setPhase("success");
        setProgress(100);
        setStageLabel("Video Status posted successfully.");
        scheduleAutoDismiss(5000);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          job.optimizedFile = null;
          setPhase("cancelled");
          setProgress(0);
          setStageLabel("Video upload cancelled.");
          setErrorMessage(null);
          scheduleAutoDismiss(3000);
        } else {
          setPhase("error");
          setStageLabel("Video upload failed");
          setErrorMessage(
            err instanceof Error
              ? err.message
              : "Failed to upload Video Status."
          );
        }
      } finally {
        inFlightRef.current = false;
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [clearDismissTimer, scheduleAutoDismiss]
  );

  const startVideoUpload = useCallback(
    (input: VideoStatusUploadInput) => {
      if (inFlightRef.current) {
        return {
          started: false,
          reason:
            "A Video Status upload is already in progress. Please wait for it to finish or cancel it.",
        };
      }

      const job: ActiveJob = {
        jobId: crypto.randomUUID(),
        input,
        optimizedFile: null,
        completedStatusId: null,
      };
      jobRef.current = job;
      void runJob(job);
      return { started: true };
    },
    [runJob]
  );

  const retryVideoUpload = useCallback(() => {
    const currentJob = jobRef.current;
    if (!currentJob || inFlightRef.current || currentJob.completedStatusId) {
      return;
    }
    void runJob(currentJob);
  }, [runJob]);

  const cancelVideoUpload = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const dismissToast = useCallback(() => {
    if (inFlightRef.current) return;
    clearDismissTimer();
    jobRef.current = null;
    setPhase("idle");
    setProgress(0);
    setStageLabel("");
    setErrorMessage(null);
  }, [clearDismissTimer]);

  const isBusy = phase === "optimizing" || phase === "uploading";

  return (
    <VideoStatusUploadContext.Provider
      value={{
        phase,
        progress,
        stageLabel,
        errorMessage,
        isBusy,
        lastCompleted,
        startVideoUpload,
        retryVideoUpload,
        cancelVideoUpload,
        dismissToast,
      }}
    >
      {children}

      {phase !== "idle" && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed right-4 bottom-4 z-50 w-[min(360px,calc(100vw-2rem))]"
        >
          <div className="pointer-events-auto rounded-2xl border border-border bg-card/95 p-3.5 shadow-xl backdrop-blur-md">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 shrink-0">
                {isBusy && (
                  <Loader2 className="size-4 animate-spin text-primary" />
                )}
                {phase === "success" && (
                  <CheckCircle2 className="size-4 text-emerald-500" />
                )}
                {phase === "error" && (
                  <AlertCircle className="size-4 text-destructive" />
                )}
                {phase === "cancelled" && (
                  <AlertCircle className="size-4 text-muted-foreground" />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-semibold text-foreground">
                    {phase === "success"
                      ? "Video Status posted successfully."
                      : stageLabel || "Video Status"}
                  </p>
                  {isBusy ? (
                    <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
                      {progress}%
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={dismissToast}
                      aria-label="Dismiss notification"
                      className="shrink-0 cursor-pointer rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>

                {fileName && phase !== "success" && (
                  <p className="truncate text-[11px] text-muted-foreground">
                    {fileName}
                  </p>
                )}

                {isBusy && (
                  <>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          "h-full rounded-full bg-primary transition-all duration-150"
                        )}
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={cancelVideoUpload}
                        className="cursor-pointer text-[11px] font-medium text-destructive hover:underline"
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}

                {phase === "error" && errorMessage && (
                  <div className="space-y-2">
                    <p className="text-[11px] leading-snug text-destructive">
                      {errorMessage}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={retryVideoUpload}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground hover:bg-primary/90"
                      >
                        <RotateCcw className="size-3" />
                        Retry
                      </button>
                      <button
                        type="button"
                        onClick={dismissToast}
                        className="cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </VideoStatusUploadContext.Provider>
  );
}
