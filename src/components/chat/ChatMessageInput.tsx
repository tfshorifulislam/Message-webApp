"use client";

import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ChatMessageInputProps } from "@/types/chat";

const TYPING_TIMEOUT_MS = 1500;

const ChatMessageInput = ({ onSend, onTypingChange }: ChatMessageInputProps) => {
  const [message, setMessage] = useState("");
  const isTypingRef = useRef(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
  };

  return (
    <div className="flex shrink-0 items-end gap-3 border-t p-4">
      <Textarea
        value={message}
        onChange={(e) => handleChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            handleSend();
          }
        }}
        placeholder="Write a message..."
        className="max-h-32 min-h-11 resize-none"
        rows={1}
      />

      <Button
        size="icon"
        className="size-11 shrink-0 cursor-pointer rounded-full"
        disabled={!message.trim()}
        onClick={handleSend}
        aria-label="Send message"
      >
        <Send className="size-4" />
      </Button>
    </div>
  );
};

export default ChatMessageInput;
