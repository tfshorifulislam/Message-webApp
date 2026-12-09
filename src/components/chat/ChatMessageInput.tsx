"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CornerUpLeft,
  FileText,
  Film,
  ImageIcon,
  Loader2,
  Mic,
  Paperclip,
  Pause,
  Play,
  Send,
  Smile,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import type {
  AttachmentDraftPayload,
  ChatMessageInputProps,
  VoiceDraftPayload,
} from "@/types/chat";
import {
  compressImageIfNeeded,
  formatAttachmentSize,
} from "@/lib/imageCompression";
import { countMessageChars } from "@/lib/messageRequest";
import {
  downsampleWaveform,
  formatVoiceDuration,
  pickSupportedVoiceMimeType,
  VOICE_MAX_DURATION_SECONDS,
} from "@/lib/voiceMessage";
import {
  MAX_MESSAGE_VIDEO_BYTES,
  MAX_RAW_CLIENT_VIDEO_BYTES,
  optimizeVideoStatusForUpload,
  probeVideoMetadata,
} from "@/lib/videoCompression";
import { CHAT_CONTENT_CONTAINER_CLASS, cn } from "@/lib/utils";

const TYPING_TIMEOUT_MS = 1500;
const MAX_ATTACHMENT_SIZE_BYTES = 25 * 1024 * 1024;
const EMOJI_GROUPS = [
  {
    label: "Smileys",
    items: ["😀", "😂", "🥹", "😍", "🥰", "😎", "🤩", "🤔", "😴", "🥳", "😭", "🤯"],
  },
  {
    label: "Gestures & Hearts",
    items: ["👍", "👎", "👏", "🙏", "🔥", "🎉", "❤️", "💙", "💚", "✨", "💯", "🤝"],
  },
];
const QUICK_STICKERS = ["👋 Hello!", "🎉 Congrats!", "🔥 On fire!", "❤️ Love it!", "😂 So funny!", "👍 Sounds good!"];

type AttachmentDraftState = {
  file: File;
  previewUrl: string | null;
  isImage: boolean;
  isVideo: boolean;
};

type VoiceDraftState = VoiceDraftPayload & {
  objectUrl: string;
};

const ChatMessageInput = ({
  onSend,
  onSendVoice,
  onSendAttachment,
  onTypingChange,
  draftValue = "",
  onDraftChange,
  replyingTo = null,
  replySenderName = null,
  onCancelReply,
  disabled = false,
  disabledReason = null,
  maxMessages = null,
  usedMessages = 0,
  maxCharacters = null,
  usedCharacters = 0,
}: ChatMessageInputProps) => {
  const [message, setMessage] = useState(draftValue);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [pickerTab, setPickerTab] = useState<"emoji" | "stickers">("emoji");
  const [attachmentDraft, setAttachmentDraft] =
    useState<AttachmentDraftState | null>(null);
  const [preserveOriginalQuality, setPreserveOriginalQuality] = useState(true);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingMs, setRecordingMs] = useState(0);
  const [liveLevels, setLiveLevels] = useState<number[]>(() =>
    Array(18).fill(0.18)
  );
  const [voiceDraft, setVoiceDraft] = useState<VoiceDraftState | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [previewCurrentMs, setPreviewCurrentMs] = useState(0);
  const [sendingVoice, setSendingVoice] = useState(false);
  const [composerNotice, setComposerNotice] = useState<string | null>(null);

  const isTypingRef = useRef(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const levelTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const samplesRef = useRef<number[]>([]);
  const recordingStartedAtRef = useRef<number>(0);
  const stopIntentRef = useRef<"cancel" | "preview" | "send">("preview");
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const voiceDraftUrlRef = useRef<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onSendVoiceRef = useRef(onSendVoice);

  useEffect(() => {
    onSendVoiceRef.current = onSendVoice;
  }, [onSendVoice]);

  const stopTyping = useCallback(() => {
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTypingChange?.(false);
    }
  }, [onTypingChange]);

  const stopMediaHardware = useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (levelTimerRef.current) {
      clearInterval(levelTimerRef.current);
      levelTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  const clearPreviewDraft = useCallback(() => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (voiceDraftUrlRef.current) {
      URL.revokeObjectURL(voiceDraftUrlRef.current);
      voiceDraftUrlRef.current = null;
    }
    setVoiceDraft(null);
    setIsPlayingPreview(false);
    setPreviewCurrentMs(0);
  }, []);

  useEffect(() => {
    return () => {
      stopTyping();
      stopIntentRef.current = "cancel";
      try {
        if (mediaRecorderRef.current?.state === "recording") {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // Ignore unmount stop errors
      }
      stopMediaHardware();
      clearPreviewDraft();
    };
  }, [clearPreviewDraft, stopMediaHardware, stopTyping]);

  useEffect(() => {
    if (disabled && isRecording) {
      stopIntentRef.current = "cancel";
      try {
        if (mediaRecorderRef.current?.state === "recording") {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // Ignore stop errors
      }
      stopMediaHardware();
    }
  }, [disabled, isRecording, stopMediaHardware]);

  useEffect(() => {
    if (replyingTo) {
      textareaRef.current?.focus();
    }
  }, [replyingTo]);

  useEffect(() => {
    setMessage(draftValue);
  }, [draftValue]);

  const clearAttachmentDraft = useCallback(() => {
    setAttachmentDraft((prev) => {
      if (prev?.previewUrl) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return null;
    });
    setUploadProgress(0);
  }, []);

  const handleChange = (value: string) => {
    setMessage(value);
    onDraftChange?.(value);
    if (composerNotice) setComposerNotice(null);

    if (!onTypingChange) return;

    if (!value.trim()) {
      stopTyping();
      return;
    }

    if (!isTypingRef.current) {
      isTypingRef.current = true;
      onTypingChange(true);
    }

    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
    }

    typingTimerRef.current = setTimeout(() => {
      isTypingRef.current = false;
      onTypingChange(false);
    }, TYPING_TIMEOUT_MS);
  };

  const trimmedMessage = message.trim();
  const hasText = Boolean(trimmedMessage);
  const currentCharCount = countMessageChars(trimmedMessage);
  const projectedTotalChars = usedCharacters + currentCharCount;
  const messageQuotaReached =
    maxMessages !== null && usedMessages >= maxMessages;
  const charQuotaAlreadyReached =
    maxCharacters !== null && usedCharacters >= maxCharacters;
  const exceedsCharQuota =
    maxCharacters !== null && projectedTotalChars > maxCharacters;
  const sendBlocked =
    disabled || messageQuotaReached || charQuotaAlreadyReached || exceedsCharQuota;
  const voiceActionDisabled = disabled || messageQuotaReached;
  const activeRecording = isRecording && !disabled;
  const activeVoiceDraft = !disabled ? voiceDraft : null;

  const handleSend = () => {
    const content = message.trim();
    if (!content || sendBlocked) return;

    stopTyping();
    setShowEmojiPicker(false);
    onSend(content);
    setMessage("");
    onDraftChange?.("");
    textareaRef.current?.focus();
  };

  const handleInsertEmoji = (emoji: string) => {
    const next = `${message}${emoji}`;
    handleChange(next);
    setShowEmojiPicker(false);
    textareaRef.current?.focus();
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const isVideoFile = file.type.startsWith("video/");
    if (isVideoFile) {
      // Videos over the upload cap are compressed at send time (below);
      // only the browser-processing ceiling applies at selection time.
      if (file.size > MAX_RAW_CLIENT_VIDEO_BYTES) {
        setComposerNotice("Video file exceeds the 1 GB browser processing limit.");
        return;
      }
    } else if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
      setComposerNotice("File exceeds the 25 MB upload limit.");
      return;
    }

    if (!onSendAttachment) {
      const next = message.trim()
        ? `${message.trim()} [Attachment: ${file.name}]`
        : `[Attachment: ${file.name}]`;
      handleChange(next);
      textareaRef.current?.focus();
      return;
    }

    clearAttachmentDraft();
    setComposerNotice(null);
    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");
    const previewUrl =
      isImage || isVideo ? URL.createObjectURL(file) : null;
    setAttachmentDraft({ file, previewUrl, isImage, isVideo });
  };

  const handleSendAttachmentDraft = async () => {
    if (!attachmentDraft || !onSendAttachment || uploadingAttachment) return;
    setUploadingAttachment(true);
    setUploadProgress(5);
    setComposerNotice(null);
    try {
      const caption = message.trim() || undefined;
      let payload: AttachmentDraftPayload;
      if (attachmentDraft.isImage) {
        const processed = await compressImageIfNeeded(
          attachmentDraft.file,
          preserveOriginalQuality
        );
        payload = {
          file: processed.blob,
          fileName: processed.fileName,
          mimeType: processed.mimeType,
          caption,
        };
      } else if (attachmentDraft.isVideo) {
        // Compress over-cap videos to the direct-upload limit (status
        // defaults are untouched: same optimizer, explicit smaller cap).
        let videoFile: File = attachmentDraft.file;
        if (videoFile.size > MAX_MESSAGE_VIDEO_BYTES) {
          const meta = await probeVideoMetadata(videoFile);
          videoFile = await optimizeVideoStatusForUpload({
            file: videoFile,
            durationSeconds: meta.durationSeconds,
            width: meta.width,
            height: meta.height,
            maxOutputBytes: MAX_MESSAGE_VIDEO_BYTES,
            onProgress: (pct) => setUploadProgress(Math.round(pct * 0.5)),
          });
        }
        payload = {
          file: videoFile,
          fileName: videoFile.name,
          mimeType: videoFile.type || "video/mp4",
          caption,
        };
      } else {
        payload = {
          file: attachmentDraft.file,
          fileName: attachmentDraft.file.name,
          mimeType: attachmentDraft.file.type || "application/octet-stream",
          caption,
        };
      }
      await onSendAttachment(payload, (pct) =>
        setUploadProgress(
          attachmentDraft.isVideo && attachmentDraft.file.size > MAX_MESSAGE_VIDEO_BYTES
            ? Math.round(50 + pct * 0.5)
            : pct
        )
      );
      clearAttachmentDraft();
      if (caption) {
        handleChange("");
      }
    } catch (err) {
      setComposerNotice(
        err instanceof Error ? err.message : "Failed to upload attachment"
      );
    } finally {
      setUploadingAttachment(false);
    }
  };

  const submitVoicePayload = useCallback(async (payload: VoiceDraftPayload) => {
    if (!onSendVoiceRef.current) return;
    setSendingVoice(true);
    setComposerNotice(null);
    try {
      await onSendVoiceRef.current(payload);
      clearPreviewDraft();
    } catch (err) {
      setComposerNotice(
        err instanceof Error ? err.message : "Failed to send voice message"
      );
    } finally {
      setSendingVoice(false);
    }
  }, [clearPreviewDraft]);

  const stopRecordingWithIntent = (intent: "cancel" | "preview" | "send") => {
    stopIntentRef.current = intent;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        stopMediaHardware();
        setIsRecording(false);
        setRecordingMs(0);
      }
    } else {
      stopMediaHardware();
      setIsRecording(false);
      setRecordingMs(0);
    }
  };

  const startRecording = async () => {
    if (voiceActionDisabled || isRecording || sendingVoice) return;

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setComposerNotice("Voice recording is not supported in this browser.");
      return;
    }

    clearPreviewDraft();
    setShowEmojiPicker(false);
    setComposerNotice(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const selectedMime = pickSupportedVoiceMimeType();
      const recorder = selectedMime
        ? new MediaRecorder(stream, { mimeType: selectedMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      samplesRef.current = [];
      stopIntentRef.current = "preview";
      recordingStartedAtRef.current = Date.now();
      mediaRecorderRef.current = recorder;

      // Capture real-time mic amplitude bars where Web Audio API is available
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioContextRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          levelTimerRef.current = setInterval(() => {
            analyser.getByteTimeDomainData(dataArray);
            let peak = 0;
            for (let i = 0; i < dataArray.length; i += 1) {
              const amplitude = Math.abs(dataArray[i] - 128) / 128;
              if (amplitude > peak) peak = amplitude;
            }
            const normalized = Math.min(1, Math.max(0.12, peak * 2.2));
            samplesRef.current.push(normalized);
            setLiveLevels((prev) => [...prev.slice(1), normalized]);
          }, 70);
        }
      } catch {
        // Fallback if AnalyserNode cannot attach
      }

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const elapsedMs = Math.max(0, Date.now() - recordingStartedAtRef.current);
        const finalMime =
          recorder.mimeType || selectedMime || "audio/webm";
        const recordedChunks = chunksRef.current;
        const recordedSamples = samplesRef.current;
        const intent = stopIntentRef.current;

        chunksRef.current = [];
        samplesRef.current = [];
        stopMediaHardware();
        setIsRecording(false);
        setRecordingMs(0);

        if (intent === "cancel") {
          return;
        }

        const blob = new Blob(recordedChunks, { type: finalMime });
        if (blob.size === 0 || elapsedMs < 250) {
          setComposerNotice("Recording was too short. Hold or speak longer.");
          return;
        }

        const draftPayload: VoiceDraftPayload = {
          blob,
          mimeType: finalMime,
          durationMs: elapsedMs,
          waveform: downsampleWaveform(recordedSamples),
        };

        if (intent === "send") {
          void submitVoicePayload(draftPayload);
          return;
        }

        const objectUrl = URL.createObjectURL(blob);
        voiceDraftUrlRef.current = objectUrl;
        setVoiceDraft({ ...draftPayload, objectUrl });
        setPreviewCurrentMs(0);
        setIsPlayingPreview(false);
      };

      recorder.onerror = () => {
        stopMediaHardware();
        setIsRecording(false);
        setRecordingMs(0);
        setComposerNotice("Microphone recording error. Please try again.");
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingMs(0);
      setLiveLevels(Array(18).fill(0.18));

      recordingTimerRef.current = setInterval(() => {
        const elapsed = Date.now() - recordingStartedAtRef.current;
        setRecordingMs(elapsed);
        if (elapsed >= VOICE_MAX_DURATION_SECONDS * 1000) {
          stopRecordingWithIntent("preview");
        }
      }, 200);
    } catch {
      setComposerNotice("Microphone permission denied.");
      stopMediaHardware();
      setIsRecording(false);
      setRecordingMs(0);
    }
  };

  const handleTogglePreviewPlayback = async () => {
    if (!voiceDraft) return;

    if (isPlayingPreview && previewAudioRef.current) {
      previewAudioRef.current.pause();
      return;
    }

    try {
      let audio = previewAudioRef.current;
      if (!audio || audio.src !== voiceDraft.objectUrl) {
        if (audio) audio.pause();
        audio = new Audio(voiceDraft.objectUrl);
        audio.addEventListener("timeupdate", () => {
          setPreviewCurrentMs(Math.round(audio!.currentTime * 1000));
        });
        audio.addEventListener("play", () => setIsPlayingPreview(true));
        audio.addEventListener("pause", () => setIsPlayingPreview(false));
        audio.addEventListener("ended", () => {
          setIsPlayingPreview(false);
          setPreviewCurrentMs(0);
          audio!.currentTime = 0;
        });
        previewAudioRef.current = audio;
      }
      await audio.play();
    } catch {
      setComposerNotice("Unable to preview recording in this browser.");
    }
  };

  const handleScrubPreview = (nextMs: number) => {
    if (!voiceDraft) return;
    const clamped = Math.min(voiceDraft.durationMs, Math.max(0, nextMs));
    setPreviewCurrentMs(clamped);
    if (previewAudioRef.current) {
      previewAudioRef.current.currentTime = clamped / 1000;
    }
  };

  return (
    <div
      className={cn(
        CHAT_CONTENT_CONTAINER_CLASS,
        "relative shrink-0 pt-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      )}
    >
      {replyingTo && (
        <div className="mb-2 flex items-center gap-2.5 rounded-2xl border border-primary/40 bg-white/95 px-3.5 py-2 shadow-sm dark:bg-surface">
          <span className="h-7 w-1 shrink-0 rounded-full bg-primary" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-foreground">
              <CornerUpLeft className="size-3" />
              Replying to {replySenderName || "message"}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {replyingTo.messageType === "voice"
                ? "Voice message"
                : replyingTo.content}
            </p>
          </div>
          {onCancelReply && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="shrink-0 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
              onClick={onCancelReply}
              aria-label="Cancel reply"
            >
              <X className="size-4" />
            </Button>
          )}
        </div>
      )}

      {attachmentDraft && (
        <div className="mb-2 flex items-center gap-3 rounded-2xl border border-black/[0.08] bg-white/95 p-2.5 shadow-sm dark:border-white/10 dark:bg-surface">
          {attachmentDraft.isImage && attachmentDraft.previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={attachmentDraft.previewUrl}
              alt={attachmentDraft.file.name}
              className="size-12 shrink-0 rounded-xl object-cover"
            />
          ) : (
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-foreground">
              {attachmentDraft.isVideo ? (
                <Film className="size-5" />
              ) : attachmentDraft.isImage ? (
                <ImageIcon className="size-5" />
              ) : (
                <FileText className="size-5" />
              )}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-foreground">
              {attachmentDraft.file.name}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span>{formatAttachmentSize(attachmentDraft.file.size)}</span>
              {attachmentDraft.isImage && (
                <label className="inline-flex cursor-pointer items-center gap-1 text-[11px]">
                  <input
                    type="checkbox"
                    checked={preserveOriginalQuality}
                    onChange={(e) => setPreserveOriginalQuality(e.target.checked)}
                    className="accent-primary"
                  />
                  Original quality
                </label>
              )}
            </div>
            {uploadingAttachment && (
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={clearAttachmentDraft}
            disabled={uploadingAttachment}
            className="size-8 shrink-0 cursor-pointer rounded-full text-muted-foreground"
            aria-label="Remove attachment"
          >
            <X className="size-4" />
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleSendAttachmentDraft()}
            disabled={uploadingAttachment || sendBlocked}
            className="h-8 shrink-0 cursor-pointer rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground"
          >
            {uploadingAttachment ? `${uploadProgress}%` : "Send"}
          </Button>
        </div>
      )}

      {showEmojiPicker && (
        <div className="absolute bottom-[calc(100%+0.25rem)] right-4 z-20 w-72 rounded-2xl border border-black/[0.06] bg-white p-2.5 shadow-xl dark:border-white/10 dark:bg-surface">
          <div className="mb-2 flex items-center gap-1 border-b border-border/60 pb-1.5">
            <button
              type="button"
              onClick={() => setPickerTab("emoji")}
              className={cn(
                "cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors",
                pickerTab === "emoji"
                  ? "bg-primary/20 text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Emojis
            </button>
            <button
              type="button"
              onClick={() => setPickerTab("stickers")}
              className={cn(
                "cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors",
                pickerTab === "stickers"
                  ? "bg-primary/20 text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Quick Stickers
            </button>
          </div>
          {pickerTab === "emoji" ? (
            <div className="space-y-2">
              {EMOJI_GROUPS.map((group) => (
                <div key={group.label}>
                  <p className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {group.label}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {group.items.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleInsertEmoji(emoji)}
                        className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-lg transition-colors hover:bg-muted"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              {QUICK_STICKERS.map((sticker) => (
                <button
                  key={sticker}
                  type="button"
                  onClick={() => {
                    setShowEmojiPicker(false);
                    onSend(sticker);
                  }}
                  className="cursor-pointer rounded-xl border border-border/60 bg-surface-muted/60 px-2.5 py-2 text-left text-xs font-semibold text-foreground transition-colors hover:bg-primary/15"
                >
                  {sticker}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {composerNotice && (
        <p className="mb-1.5 px-3 text-[11px] text-destructive">
          {composerNotice}
        </p>
      )}

      {(disabledReason || exceedsCharQuota) && (
        <p className="mb-1.5 px-3 text-[11px] font-medium text-destructive">
          {exceedsCharQuota
            ? `Message request character limit exceeded (${projectedTotalChars}/${maxCharacters}).`
            : disabledReason}
        </p>
      )}

      <input
        ref={fileInputRef}
        type="file"
        onChange={handleFileSelected}
        className="hidden"
        aria-hidden="true"
      />

      {/* Floating White Pill Message Composer */}
      <div className="flex min-h-[50px] items-center gap-1.5 rounded-full border border-black/[0.06] bg-white px-2.5 py-1 shadow-[0_2px_12px_rgba(0,0,0,0.06)] transition-shadow focus-within:ring-2 focus-within:ring-primary/25 dark:border-white/10 dark:bg-surface">
        {activeRecording ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => stopRecordingWithIntent("cancel")}
              className="size-9 shrink-0 cursor-pointer rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              aria-label="Cancel voice recording"
              title="Cancel recording"
            >
              <Trash2 className="size-[18px]" />
            </Button>

            <div className="flex min-w-0 flex-1 items-center gap-2.5 px-1">
              <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-rose-500" />
              <span className="shrink-0 text-xs font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                {formatVoiceDuration(recordingMs)}
              </span>
              <div
                className="flex h-6 min-w-0 flex-1 items-center gap-[3px] overflow-hidden"
                aria-hidden="true"
              >
                {liveLevels.map((lvl, idx) => (
                  <span
                    key={idx}
                    style={{ height: `${Math.round(Math.max(0.16, lvl) * 22)}px` }}
                    className="w-[3px] shrink-0 rounded-full bg-rose-500/75 transition-all duration-75"
                  />
                ))}
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => stopRecordingWithIntent("preview")}
              className="size-9 shrink-0 cursor-pointer rounded-full border-rose-500/30 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
              aria-label="Stop recording to preview"
              title="Stop & preview"
            >
              <Square className="size-3.5 fill-current" />
            </Button>

            <Button
              type="button"
              size="icon"
              onClick={() => stopRecordingWithIntent("send")}
              className="size-9 shrink-0 cursor-pointer rounded-full bg-primary text-primary-foreground shadow-sm transition-transform active:scale-95"
              aria-label="Send voice message"
              title="Send voice message"
            >
              <Send className="size-4" />
            </Button>
          </>
        ) : activeVoiceDraft ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={sendingVoice}
              onClick={clearPreviewDraft}
              className="size-9 shrink-0 cursor-pointer rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              aria-label="Discard voice draft"
              title="Discard voice note"
            >
              <Trash2 className="size-[18px]" />
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="icon"
              disabled={sendingVoice}
              onClick={() => void handleTogglePreviewPlayback()}
              className="size-9 shrink-0 cursor-pointer rounded-full"
              aria-label={isPlayingPreview ? "Pause preview" : "Play preview"}
              title={isPlayingPreview ? "Pause" : "Preview"}
            >
              {isPlayingPreview ? (
                <Pause className="size-4 fill-current" />
              ) : (
                <Play className="ml-0.5 size-4 fill-current" />
              )}
            </Button>

            <div className="relative flex h-7 min-w-0 flex-1 items-center gap-[2px] px-1">
              {activeVoiceDraft.waveform.map((peak, idx) => {
                const progress =
                  activeVoiceDraft.durationMs > 0
                    ? previewCurrentMs / activeVoiceDraft.durationMs
                    : 0;
                const filled =
                  progress >= (idx + 1) / activeVoiceDraft.waveform.length;
                return (
                  <span
                    key={idx}
                    style={{ height: `${Math.round(Math.max(0.16, peak) * 22)}px` }}
                    className={cn(
                      "min-w-[2px] flex-1 rounded-full transition-colors",
                      filled ? "bg-primary" : "bg-muted-foreground/30"
                    )}
                  />
                );
              })}
              <input
                type="range"
                min={0}
                max={Math.max(100, activeVoiceDraft.durationMs)}
                step={50}
                value={Math.min(previewCurrentMs, activeVoiceDraft.durationMs)}
                onChange={(e) => handleScrubPreview(Number(e.target.value))}
                aria-label="Seek voice preview"
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </div>

            <span className="shrink-0 px-1 text-xs font-medium tabular-nums text-muted-foreground">
              {formatVoiceDuration(
                isPlayingPreview || previewCurrentMs > 0
                  ? previewCurrentMs
                  : activeVoiceDraft.durationMs
              )}
            </span>

            <Button
              type="button"
              size="icon"
              disabled={sendingVoice || voiceActionDisabled}
              onClick={() =>
                void submitVoicePayload({
                  blob: activeVoiceDraft.blob,
                  mimeType: activeVoiceDraft.mimeType,
                  durationMs: activeVoiceDraft.durationMs,
                  waveform: activeVoiceDraft.waveform,
                })
              }
              className="size-9 shrink-0 cursor-pointer rounded-full bg-primary text-primary-foreground shadow-sm transition-transform active:scale-95 disabled:opacity-60"
              aria-label="Send voice message"
              title="Send voice message"
            >
              {sendingVoice ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Send className="size-4" />
              )}
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={disabled || messageQuotaReached || charQuotaAlreadyReached}
              onClick={() => fileInputRef.current?.click()}
              className="size-9 shrink-0 cursor-pointer rounded-full text-muted-foreground hover:bg-muted/70 hover:text-foreground"
              aria-label="Attach file"
              title="Attach file"
            >
              <Paperclip className="size-[19px]" />
            </Button>

            <Textarea
              ref={textareaRef}
              value={message}
              disabled={disabled || messageQuotaReached || charQuotaAlreadyReached}
              onChange={(e) => handleChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                } else if (e.key === "Escape" && replyingTo) {
                  e.preventDefault();
                  onCancelReply?.();
                }
              }}
              placeholder={
                messageQuotaReached || charQuotaAlreadyReached
                  ? "Message request limit reached"
                  : "Message"
              }
              aria-label="Message"
              className="max-h-32 min-h-9 flex-1 resize-none border-0 bg-transparent px-1.5 py-2 text-sm leading-5 shadow-none focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
              rows={1}
            />

            {maxCharacters !== null && (
              <span
                className={cn(
                  "shrink-0 px-1 text-[11px] font-medium tabular-nums",
                  exceedsCharQuota || charQuotaAlreadyReached
                    ? "text-destructive"
                    : "text-muted-foreground"
                )}
              >
                {projectedTotalChars}/{maxCharacters}
              </span>
            )}

            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={disabled || messageQuotaReached || charQuotaAlreadyReached}
              onClick={() => setShowEmojiPicker((prev) => !prev)}
              className="size-9 shrink-0 cursor-pointer rounded-full text-muted-foreground hover:bg-muted/70 hover:text-foreground"
              aria-label="Insert emoji"
              title="Emoji"
            >
              <Smile className="size-[19px]" />
            </Button>

            {hasText ? (
              <Button
                type="button"
                size="icon"
                disabled={sendBlocked}
                className="size-9 shrink-0 cursor-pointer rounded-full bg-primary text-primary-foreground shadow-sm transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                onClick={handleSend}
                aria-label="Send message"
                title="Send message"
              >
                <Send className="size-4" />
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={voiceActionDisabled || sendingVoice}
                onClick={() => void startRecording()}
                className="size-9 shrink-0 cursor-pointer rounded-full text-muted-foreground hover:bg-muted/70 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Record voice message"
                title="Voice message"
              >
                <Mic className="size-[19px]" />
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default ChatMessageInput;
