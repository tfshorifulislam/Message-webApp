"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  Ban,
  Check,
  CheckCheck,
  Clock3,
  CornerUpLeft,
  Loader2,
  MessageCircle,
  Pencil,
  Reply,
  Trash2,
  X,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ChatMessageListProps, Message } from "@/types/chat";
import { CHAT_CONTENT_CONTAINER_CLASS, cn } from "@/lib/utils";

function dateKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function formatDateLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfDate = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  ).getTime();
  const dayDiff = Math.round((startOfToday - startOfDate) / 86_400_000);

  if (dayDiff <= 0) return "Today";
  if (dayDiff === 1) return "Yesterday";
  if (dayDiff < 7) {
    return date.toLocaleDateString("en-US", { weekday: "long" });
  }
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function MessageStatusIcon({ status }: { status: Message["status"] }) {
  if (status === "sending") {
    return <Clock3 className="size-3" aria-label="Sending" />;
  }
  if (status === "sent") {
    return <Check className="size-3" aria-label="Sent" />;
  }
  return (
    <CheckCheck
      className={cn(
        "size-3",
        status === "read" ? "text-sky-600 dark:text-sky-300" : undefined
      )}
      aria-label={status === "read" ? "Read" : "Delivered"}
    />
  );
}

const ChatMessageList = ({
  messages,
  currentUserId,
  isGroup = false,
  participants = [],
  isLoading = false,
  onEditMessage,
  onDeleteMessage,
  onReplyMessage,
  hasOlderMessages = false,
  isLoadingOlder = false,
  onLoadOlder,
}: ChatMessageListProps) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const nearBottomRef = useRef(true);
  const preserveOnNextUpdateRef = useRef(false);
  const previousScrollHeightRef = useRef(0);
  const wasLoadingOlderRef = useRef(isLoadingOlder);

  const participantsById = useMemo(() => {
    const map = new Map<string, string>();
    for (const participant of participants) {
      map.set(participant.id, participant.name);
    }
    return map;
  }, [participants]);

  const rows = useMemo(() => {
    type Row =
      | { type: "date"; key: string; label: string }
      | {
          type: "message";
          key: string;
          message: Message;
          showSender: boolean;
          isLast: boolean;
        };

    const out: Row[] = [];
    let previousDateKey = "";
    let previousSender: string | null = null;

    messages.forEach((message, index) => {
      const key = dateKey(message.createdAt);
      if (key !== previousDateKey) {
        out.push({
          type: "date",
          key: `date-${key}`,
          label: formatDateLabel(message.createdAt),
        });
        previousDateKey = key;
        previousSender = null;
      }

      const isMine = message.senderId === currentUserId;
      const showSender =
        isGroup && !isMine && previousSender !== message.senderId;

      out.push({
        type: "message",
        key: message.id,
        message,
        showSender,
        isLast: index === messages.length - 1,
      });
      previousSender = message.senderId;
    });

    return out;
  }, [messages, currentUserId, isGroup]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    if (preserveOnNextUpdateRef.current) {
      const previousHeight = previousScrollHeightRef.current;
      requestAnimationFrame(() => {
        if (!scrollRef.current) return;
        scrollRef.current.scrollTop =
          scrollRef.current.scrollHeight - previousHeight;
        preserveOnNextUpdateRef.current = false;
      });
      return;
    }

    if (nearBottomRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
  }, [messages.length]);

  useEffect(() => {
    if (wasLoadingOlderRef.current && !isLoadingOlder) {
      const timer = setTimeout(() => {
        preserveOnNextUpdateRef.current = false;
      }, 80);
      return () => clearTimeout(timer);
    }
    wasLoadingOlderRef.current = isLoadingOlder;
    return undefined;
  }, [isLoadingOlder]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distance < 120;
    nearBottomRef.current = near;
    setIsNearBottom(near);
  };

  const scrollToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    nearBottomRef.current = true;
    setIsNearBottom(true);
  };

  const handleLoadOlder = () => {
    const el = scrollRef.current;
    if (!el || !onLoadOlder) return;
    previousScrollHeightRef.current = el.scrollHeight;
    preserveOnNextUpdateRef.current = true;
    onLoadOlder();
  };

  const startEdit = (messageId: string, content: string) => {
    setEditingId(messageId);
    setEditValue(content);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValue("");
  };

  const saveEdit = async (messageId: string) => {
    const trimmed = editValue.trim();
    if (!trimmed) return;

    setSubmittingId(messageId);
    try {
      await onEditMessage(messageId, trimmed);
      setEditingId(null);
      setEditValue("");
    } finally {
      setSubmittingId(null);
    }
  };

  const handleDelete = async (messageId: string) => {
    setSubmittingId(messageId);
    try {
      await onDeleteMessage(messageId);
    } finally {
      setSubmittingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="chat-canvas min-h-0 flex-1 overflow-hidden">
        <div
          className={cn(
            CHAT_CONTENT_CONTAINER_CLASS,
            "flex flex-col gap-4 py-4 sm:py-6"
          )}
        >
          {[0, 1, 2, 3, 4, 5].map((item) => {
            const isMine = item % 2 === 1;
            return (
              <div
                key={item}
                className={cn(
                  "flex w-full",
                  isMine ? "justify-end" : "justify-start"
                )}
              >
                <Skeleton
                  className={cn(
                    "h-14 rounded-2xl",
                    item % 3 === 0 ? "w-52" : item % 3 === 1 ? "w-64" : "w-44"
                  )}
                />
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="chat-canvas flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="flex size-16 items-center justify-center rounded-2xl bg-surface/90 shadow-sm ring-1 ring-border">
          <MessageCircle className="size-7 text-muted-foreground" />
        </div>
        <p className="mt-4 text-sm font-semibold">No messages yet</p>
        <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
          Send a message to start the conversation. It only takes a moment.
        </p>
      </div>
    );
  }

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="custom-scrollbar chat-canvas h-full overflow-y-auto overscroll-contain"
      >
        <div
          className={cn(
            CHAT_CONTENT_CONTAINER_CLASS,
            "flex flex-col gap-1 py-4"
          )}
        >
          {hasOlderMessages && (
            <div className="flex justify-center pb-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleLoadOlder}
                disabled={isLoadingOlder}
                className="h-8 cursor-pointer gap-1.5 rounded-full bg-surface/90 text-xs shadow-sm"
              >
                {isLoadingOlder ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Clock3 className="size-3.5" />
                )}
                {isLoadingOlder ? "Loading older messages" : "Load older messages"}
              </Button>
            </div>
          )}

          {rows.map((row) => {
            if (row.type === "date") {
              return (
                <div key={row.key} className="flex justify-center py-3">
                  <span className="rounded-full border border-border/70 bg-surface/90 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground shadow-sm backdrop-blur">
                    {row.label}
                  </span>
                </div>
              );
            }

            const message = row.message;
            const isMine = message.senderId === currentUserId;
            const isDeleted = Boolean(message.deletedAt);
            const isEdited =
              !isDeleted && message.updatedAt !== message.createdAt;
            const isEditing = editingId === message.id;
            const senderName = isMine
              ? "You"
              : participantsById.get(message.senderId) || "Member";
            const repliedMessage = message.replyToId
              ? messages.find((m) => m.id === message.replyToId)
              : null;
            const repliedSenderName = repliedMessage
              ? repliedMessage.senderId === currentUserId
                ? "You"
                : participantsById.get(repliedMessage.senderId) || "Member"
              : null;

            return (
              <div
                key={row.key}
                className={cn(
                  "group flex w-full items-end gap-1.5 sm:gap-2",
                  isMine ? "justify-end" : "justify-start",
                  row.isLast && "message-in"
                )}
              >
                {!isMine && isGroup && (
                  <div className="w-7 shrink-0 self-end pb-1">
                    {row.showSender && (
                      <Avatar className="size-7">
                        <AvatarImage
                          src={
                            participants.find((p) => p.id === message.senderId)
                              ?.avatarUrl ?? undefined
                          }
                          alt={senderName}
                        />
                        <AvatarFallback className="bg-secondary/10 text-[10px] font-semibold text-foreground dark:bg-white/10">
                          {senderName.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                    )}
                  </div>
                )}

                {isMine && !isDeleted && !isEditing && (
                  <div className="flex shrink-0 items-center gap-1 self-center opacity-100 transition-opacity focus-within:opacity-100 md:opacity-0 md:group-hover:opacity-100">
                    {onReplyMessage && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="size-7 cursor-pointer rounded-full border border-border/60 bg-surface/90 text-muted-foreground shadow-sm hover:text-foreground"
                        onClick={() => onReplyMessage(message)}
                        aria-label="Reply to message"
                        title="Reply"
                      >
                        <Reply className="size-3.5" />
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="size-7 cursor-pointer rounded-full border border-border/60 bg-surface/90 text-muted-foreground shadow-sm hover:text-foreground"
                      onClick={() => startEdit(message.id, message.content)}
                      disabled={submittingId === message.id}
                      aria-label="Edit message"
                      title="Edit"
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="size-7 cursor-pointer rounded-full border border-border/60 bg-surface/90 text-muted-foreground shadow-sm hover:text-destructive"
                      onClick={() => void handleDelete(message.id)}
                      disabled={submittingId === message.id}
                      aria-label="Delete message"
                      title="Delete"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                )}

                <div
                  className={cn(
                    "min-w-0 max-w-[84%] px-3 py-2 shadow-sm sm:max-w-[72%] sm:px-3.5 sm:py-2.5",
                    isMine
                      ? "rounded-2xl rounded-br-md bg-bubble-out text-bubble-out-foreground"
                      : "rounded-2xl rounded-bl-md border border-border/70 bg-bubble-in text-bubble-in-foreground"
                  )}
                >
                  {!isMine && isGroup && row.showSender && (
                    <p className="mb-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      {senderName}
                    </p>
                  )}

                  {repliedMessage && !isDeleted && (
                    <div
                      className={cn(
                        "mb-1.5 rounded-lg border-l-[3px] px-2.5 py-1.5",
                        isMine
                          ? "border-primary bg-black/5 dark:bg-white/10"
                          : "border-primary bg-primary/10"
                      )}
                    >
                      <p className="text-[10px] font-semibold text-foreground/80">
                        {repliedSenderName}
                      </p>
                      <p className="line-clamp-2 text-xs leading-snug text-muted-foreground">
                        {repliedMessage.content}
                      </p>
                    </div>
                  )}

                  {isEditing ? (
                    <div className="flex items-center gap-1.5">
                      <Input
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void saveEdit(message.id);
                          } else if (e.key === "Escape") {
                            cancelEdit();
                          }
                        }}
                        className="h-8 bg-surface text-sm text-foreground"
                        autoFocus
                        aria-label="Edit message text"
                      />
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="secondary"
                        className="size-8 shrink-0 cursor-pointer rounded-full"
                        onClick={() => void saveEdit(message.id)}
                        disabled={
                          submittingId === message.id || !editValue.trim()
                        }
                        aria-label="Save edit"
                      >
                        <Check className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        className="size-8 shrink-0 cursor-pointer rounded-full"
                        onClick={cancelEdit}
                        aria-label="Cancel edit"
                      >
                        <X className="size-3.5" />
                      </Button>
                    </div>
                  ) : isDeleted ? (
                    <p className="flex items-center gap-1.5 text-sm italic opacity-70">
                      <Ban className="size-3.5 shrink-0" />
                      {message.content}
                    </p>
                  ) : (
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                      {message.content}
                    </p>
                  )}

                  <div
                    className={cn(
                      "mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums",
                      isMine
                        ? "text-bubble-out-foreground/65"
                        : "text-muted-foreground"
                    )}
                  >
                    {isEdited && <span className="italic">edited</span>}
                    <span>{formatTime(message.createdAt)}</span>
                    {isMine && !isDeleted && (
                      <MessageStatusIcon status={message.status} />
                    )}
                  </div>
                </div>

                {!isMine && !isDeleted && onReplyMessage && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="size-7 shrink-0 cursor-pointer self-center rounded-full border border-border/60 bg-surface/90 text-muted-foreground opacity-100 shadow-sm transition-opacity hover:text-foreground focus-within:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                    onClick={() => onReplyMessage(message)}
                    aria-label="Reply to message"
                    title="Reply"
                  >
                    <CornerUpLeft className="size-3.5" />
                  </Button>
                )}
              </div>
            );
          })}

          <div className="h-1" />
        </div>
      </div>

      {!isNearBottom && (
        <Button
          type="button"
          size="icon"
          onClick={scrollToBottom}
          aria-label="Scroll to latest messages"
          title="Scroll to latest"
          className="absolute bottom-4 right-4 size-10 cursor-pointer rounded-full border border-border bg-surface text-foreground shadow-lg transition-transform hover:scale-105"
        >
          <ArrowDown className="size-4" />
        </Button>
      )}
    </div>
  );
};

export default ChatMessageList;
