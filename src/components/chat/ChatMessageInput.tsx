"use client";

import { useEffect, useRef, useState } from "react";
import {
  CornerUpLeft,
  Mic,
  Paperclip,
  Send,
  Smile,
  Square,
  X,
} from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ChatMessageInputProps } from "@/types/chat";
import { countMessageChars } from "@/lib/messageRequest";
import { CHAT_CONTENT_CONTAINER_CLASS, cn } from "@/lib/utils";

const TYPING_TIMEOUT_MS = 1500;
const QUICK_EMOJIS = [
  "😀",
  "😂",
  "😍",
  "🥰",
  "👍",
  "🙏",
  "🔥",
  "🎉",
  "❤️",
  "👏",
  "😎",
  "🤔",
];

const ChatMessageInput = ({
  onSend,
  onTypingChange,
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
  const [message, setMessage] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [composerNotice, setComposerNotice] = useState<string | null>(null);

  const isTypingRef = useRef(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopTyping = () => {
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTypingChange?.(false);
    }
  };

  const cleanupRecorder = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setRecordingSeconds(0);
  };

  useEffect(() => {
    return () => {
      stopTyping();
      cleanupRecorder();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (replyingTo) {
      textareaRef.current?.focus();
    }
  }, [replyingTo]);

  const handleChange = (value: string) => {
    setMessage(value);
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

  const handleSend = () => {
    const content = message.trim();
    if (!content || sendBlocked) return;

    stopTyping();
    setShowEmojiPicker(false);
    onSend(content);
    setMessage("");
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
    const next = message.trim()
      ? `${message.trim()} [Attachment: ${file.name}]`
      : `[Attachment: ${file.name}]`;
    handleChange(next);
    textareaRef.current?.focus();
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      const duration = recordingSeconds;
      mediaRecorderRef.current?.stop();
      cleanupRecorder();
      if (duration > 0) {
        onSend(`[Voice message · ${duration}s]`);
      }
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setComposerNotice("Audio recording is not supported in this browser.");
      return;
    }

    try {
      setComposerNotice(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setComposerNotice("Microphone permission denied.");
      cleanupRecorder();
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
              {replyingTo.content}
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

      {showEmojiPicker && (
        <div className="absolute bottom-[calc(100%+0.25rem)] right-4 z-20 flex flex-wrap gap-1 rounded-2xl border border-black/[0.06] bg-white p-2 shadow-lg dark:border-white/10 dark:bg-surface">
          {QUICK_EMOJIS.map((emoji) => (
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

        {isRecording ? (
          <div className="flex min-w-0 flex-1 items-center gap-2 px-2 text-xs font-medium text-rose-600 dark:text-rose-400">
            <span className="size-2 animate-pulse rounded-full bg-rose-500" />
            <span>Recording {recordingSeconds}s...</span>
            <button
              type="button"
              onClick={cleanupRecorder}
              className="ml-auto cursor-pointer text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
          </div>
        ) : (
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
        )}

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
            variant={isRecording ? "destructive" : "ghost"}
            size="icon"
            disabled={disabled || messageQuotaReached || charQuotaAlreadyReached}
            onClick={() => void handleToggleRecording()}
            className={
              isRecording
                ? "size-9 shrink-0 cursor-pointer rounded-full"
                : "size-9 shrink-0 cursor-pointer rounded-full text-muted-foreground hover:bg-muted/70 hover:text-foreground"
            }
            aria-label={isRecording ? "Stop and send voice note" : "Record voice message"}
            title={isRecording ? "Stop & send" : "Voice message"}
          >
            {isRecording ? (
              <Square className="size-4" />
            ) : (
              <Mic className="size-[19px]" />
            )}
          </Button>
        )}
      </div>
    </div>
  );
};

export default ChatMessageInput;
