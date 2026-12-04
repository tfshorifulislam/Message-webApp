"use client";

import { useEffect, useRef, useState } from "react";
import { CornerUpLeft, Send, X } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ChatMessageInputProps } from "@/types/chat";

const TYPING_TIMEOUT_MS = 1500;

const ChatMessageInput = ({
  onSend,
  onTypingChange,
  replyingTo = null,
  replySenderName = null,
  onCancelReply,
}: ChatMessageInputProps) => {
  const [message, setMessage] = useState("");
  const isTypingRef = useRef(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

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

  useEffect(() => {
    return () => {
      stopTyping();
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

  const handleSend = () => {
    const content = message.trim();

    if (!content) return;

    stopTyping();
    onSend(content);
    setMessage("");
    textareaRef.current?.focus();
  };

  return (
    <div className="shrink-0 border-t bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/80">
      {replyingTo && (
        <div className="mx-3 mt-2 flex items-center gap-2.5 rounded-xl border border-primary/40 bg-primary/5 px-3 py-2 sm:mx-4">
          <span className="h-8 w-1 shrink-0 rounded-full bg-primary" />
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

      <div className="flex items-end gap-2 px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:gap-3 sm:px-4">
        <div className="relative min-w-0 flex-1 rounded-2xl border border-transparent bg-muted/60 transition-colors focus-within:border-ring/60 focus-within:bg-surface focus-within:ring-2 focus-within:ring-ring/20">
          <Textarea
            ref={textareaRef}
            value={message}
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
            placeholder="Write a message..."
            aria-label="Message"
            className="max-h-40 min-h-11 resize-none border-0 bg-transparent px-4 py-3 text-sm shadow-none focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
            rows={1}
          />
        </div>

        <Button
          size="icon"
          className="size-11 shrink-0 cursor-pointer rounded-full shadow-sm transition-transform active:scale-95 disabled:shadow-none"
          disabled={!message.trim()}
          onClick={handleSend}
          aria-label="Send message"
          title="Send message"
        >
          <Send className="size-[18px]" />
        </Button>
      </div>

      <p className="hidden px-4 pb-2 text-[10px] font-medium text-muted-foreground sm:block">
        Enter to send · Shift + Enter for a new line
      </p>
    </div>
  );
};

export default ChatMessageInput;
