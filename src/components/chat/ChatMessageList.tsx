"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  Ban,
  Check,
  CheckCheck,
  Clock3,
  CornerUpLeft,
  Forward,
  Loader2,
  Lock,
  MessageCircle,
  MoreVertical,
  Pencil,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Pin,
  PinOff,
  Reply,
  Star,
  Timer,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CallRecord, ChatMessageListProps, Message } from "@/types/chat";
import {
  getCallTimelineTimestamp,
  getTimelineCallPresentation,
  isFinalizedCall,
} from "@/lib/callDisplay";
import { CHAT_CONTENT_CONTAINER_CLASS, cn } from "@/lib/utils";
import MessageAttachmentView from "./MessageAttachmentView";
import VoiceMessagePlayer from "./VoiceMessagePlayer";

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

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
  calls = [],
  currentUserId,
  isGroup = false,
  participants = [],
  isLoading = false,
  onEditMessage,
  onDeleteMessage,
  onReplyMessage,
  onToggleReaction,
  onTogglePinMessage,
  onToggleStarMessage,
  onForwardMessage,
  onOpenSharedStatus,
  highlightedMessageId = null,
  hasOlderMessages = false,
  isLoadingOlder = false,
  onLoadOlder,
}: ChatMessageListProps) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [openMenuForId, setOpenMenuForId] = useState<string | null>(null);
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

  const timelineCalls = useMemo(() => {
    const finalized = calls.filter(isFinalizedCall);
    if (!hasOlderMessages || messages.length === 0) {
      return finalized;
    }
    const oldestMessageMs = new Date(messages[0].createdAt).getTime();
    if (Number.isNaN(oldestMessageMs)) return finalized;
    return finalized.filter((call) => {
      const callMs = new Date(getCallTimelineTimestamp(call)).getTime();
      return Number.isNaN(callMs) || callMs >= oldestMessageMs;
    });
  }, [calls, hasOlderMessages, messages]);

  const rows = useMemo(() => {
    type TimelineItem =
      | { kind: "message"; timestampMs: number; message: Message }
      | { kind: "call"; timestampMs: number; timestampIso: string; call: CallRecord };

    type Row =
      | { type: "date"; key: string; label: string }
      | {
          type: "message";
          key: string;
          message: Message;
          showSender: boolean;
          isLast: boolean;
        }
      | {
          type: "call";
          key: string;
          call: CallRecord;
          isLast: boolean;
        };

    const items: TimelineItem[] = [
      ...messages.map((message) => ({
        kind: "message" as const,
        timestampMs: new Date(message.createdAt).getTime() || 0,
        message,
      })),
      ...timelineCalls.map((call) => {
        const timestampIso = getCallTimelineTimestamp(call);
        return {
          kind: "call" as const,
          timestampMs: new Date(timestampIso).getTime() || 0,
          timestampIso,
          call,
        };
      }),
    ].sort((a, b) => a.timestampMs - b.timestampMs);

    const out: Row[] = [];
    let previousDateKey = "";
    let previousSender: string | null = null;

    items.forEach((item, index) => {
      const dateIso =
        item.kind === "message" ? item.message.createdAt : item.timestampIso;
      const key = dateKey(dateIso);
      if (key !== previousDateKey) {
        out.push({
          type: "date",
          key: `date-${key}`,
          label: formatDateLabel(dateIso),
        });
        previousDateKey = key;
        previousSender = null;
      }

      const isLast = index === items.length - 1;
      if (item.kind === "call") {
        out.push({
          type: "call",
          key: `call-${item.call.id}`,
          call: item.call,
          isLast,
        });
        previousSender = null;
        return;
      }

      const message = item.message;
      const isMine = message.senderId === currentUserId;
      const showSender =
        isGroup && !isMine && previousSender !== message.senderId;

      out.push({
        type: "message",
        key: message.clientKey ?? message.id,
        message,
        showSender,
        isLast,
      });
      previousSender = message.senderId;
    });

    return out;
  }, [messages, timelineCalls, currentUserId, isGroup]);

  const lastRowKey = rows.length > 0 ? rows[rows.length - 1]?.key ?? null : null;
  const prevLastRowKeyRef = useRef<string | null>(lastRowKey);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    prevLastRowKeyRef.current = lastRowKey;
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

    const prevLastKey = prevLastRowKeyRef.current;
    prevLastRowKeyRef.current = lastRowKey;

    if (lastRowKey && lastRowKey !== prevLastKey && nearBottomRef.current) {
      requestAnimationFrame(() => {
        if (!scrollRef.current) return;
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      });
    }
  }, [lastRowKey, rows.length]);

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

  useEffect(() => {
    if (!highlightedMessageId || !scrollRef.current) return;
    const target = scrollRef.current.querySelector(
      `[data-message-id="${highlightedMessageId}"]`
    );
    if (target instanceof HTMLElement) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightedMessageId]);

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
      <div className="min-h-0 flex-1 overflow-hidden">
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

  if (messages.length === 0 && timelineCalls.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 text-center">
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
        className="custom-scrollbar h-full overflow-y-auto overscroll-contain"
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

            if (row.type === "call") {
              const presentation = getTimelineCallPresentation(
                row.call,
                currentUserId
              );
              return (
                <div
                  key={row.key}
                  className={cn(
                    "flex w-full items-center py-0.5",
                    presentation.isOutgoing ? "justify-end" : "justify-start",
                    row.isLast && "message-in"
                  )}
                >
                  {!presentation.isOutgoing && isGroup && (
                    <div className="w-7 shrink-0" />
                  )}
                  <div
                    className={cn(
                      "flex min-w-[210px] max-w-[84%] items-center gap-3 px-3.5 py-2.5 shadow-sm sm:max-w-[72%]",
                      presentation.isOutgoing
                        ? "rounded-2xl rounded-br-md bg-bubble-out text-bubble-out-foreground"
                        : "rounded-2xl rounded-bl-md border border-border/70 bg-bubble-in text-bubble-in-foreground"
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-full",
                        presentation.variant === "missed"
                          ? "bg-destructive/12 text-destructive"
                          : presentation.variant === "outgoing"
                            ? "bg-emerald-600/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
                            : "bg-sky-500/12 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300"
                      )}
                    >
                      {presentation.variant === "missed" ? (
                        <PhoneMissed className="size-4" />
                      ) : presentation.isVideo ? (
                        <Video className="size-4" />
                      ) : presentation.isOutgoing ? (
                        <PhoneOutgoing className="size-4" />
                      ) : (
                        <PhoneIncoming className="size-4" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          "text-sm font-semibold leading-tight",
                          presentation.variant === "missed" &&
                            "text-destructive"
                        )}
                      >
                        {presentation.title}
                      </p>
                      <div
                        className={cn(
                          "mt-0.5 flex items-center justify-between gap-3 text-[11px]",
                          presentation.isOutgoing
                            ? "text-bubble-out-foreground/70"
                            : "text-muted-foreground"
                        )}
                      >
                        <span className="truncate">{presentation.subtitle}</span>
                        <span className="shrink-0 tabular-nums text-[10px]">
                          {formatTime(presentation.timestampIso)}
                        </span>
                      </div>
                    </div>
                  </div>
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

            const reactions = message.reactions ?? [];
            const isHighlighted = highlightedMessageId === message.id;
            const canEdit =
              isMine &&
              message.messageType === "text" &&
              !message.attachment;
            const hasActions = Boolean(
              onToggleReaction ||
                onReplyMessage ||
                onForwardMessage ||
                onToggleStarMessage ||
                onTogglePinMessage ||
                isMine
            );
            const hasPrimaryActions = Boolean(
              onReplyMessage ||
                onForwardMessage ||
                onToggleStarMessage ||
                onTogglePinMessage ||
                canEdit
            );
            const isMenuOpen = openMenuForId === message.id;

            const renderActionMenu = () => {
              if (!hasActions) return null;

              return (
                <div
                  className={cn(
                    "relative flex shrink-0 items-center self-center transition-opacity focus-within:opacity-100",
                    isMenuOpen
                      ? "opacity-100"
                      : "opacity-100 md:opacity-0 md:group-hover:opacity-100"
                  )}
                >
                  <DropdownMenu
                    open={isMenuOpen}
                    onOpenChange={(open) =>
                      setOpenMenuForId(open ? message.id : null)
                    }
                  >
                    <DropdownMenuTrigger
                      aria-label="Message actions"
                      title="More actions"
                      className="flex size-7 cursor-pointer items-center justify-center rounded-full border border-border/60 bg-surface/90 text-muted-foreground shadow-sm outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
                    >
                      <MoreVertical className="size-3.5" />
                    </DropdownMenuTrigger>

                    <DropdownMenuContent
                      side="bottom"
                      align={isMine ? "end" : "start"}
                      sideOffset={6}
                      className="min-w-44 max-w-[calc(100vw-2rem)]"
                    >
                      {onToggleReaction && (
                        <>
                          <div className="flex items-center justify-between gap-0.5 px-1.5 py-1">
                            {QUICK_REACTIONS.map((emoji) => {
                              const isReacted = reactions.some(
                                (r) => r.emoji === emoji && r.reactedByMe
                              );
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  aria-label={`React with ${emoji}`}
                                  onClick={() => {
                                    setOpenMenuForId(null);
                                    void onToggleReaction(message.id, emoji);
                                  }}
                                  className={cn(
                                    "flex size-7 cursor-pointer items-center justify-center rounded-full text-base leading-none transition-transform hover:scale-120 hover:bg-muted",
                                    isReacted && "bg-primary/15 ring-1 ring-primary/40"
                                  )}
                                >
                                  {emoji}
                                </button>
                              );
                            })}
                          </div>
                          {(hasPrimaryActions || isMine) && (
                            <DropdownMenuSeparator />
                          )}
                        </>
                      )}

                      {onReplyMessage && (
                        <DropdownMenuItem
                          onClick={() => onReplyMessage(message)}
                        >
                          {isMine ? (
                            <Reply className="size-4" />
                          ) : (
                            <CornerUpLeft className="size-4" />
                          )}
                          Reply
                        </DropdownMenuItem>
                      )}

                      {onForwardMessage && (
                        <DropdownMenuItem
                          onClick={() => onForwardMessage(message)}
                        >
                          <Forward className="size-4" />
                          Forward
                        </DropdownMenuItem>
                      )}

                      {onToggleStarMessage && (
                        <DropdownMenuItem
                          onClick={() =>
                            void onToggleStarMessage(
                              message.id,
                              !message.isStarred
                            )
                          }
                        >
                          <Star
                            className={cn(
                              "size-4",
                              message.isStarred &&
                                "fill-current text-amber-500"
                            )}
                          />
                          {message.isStarred ? "Unstar" : "Star"}
                        </DropdownMenuItem>
                      )}

                      {onTogglePinMessage && (
                        <DropdownMenuItem
                          onClick={() =>
                            void onTogglePinMessage(
                              message.id,
                              !message.isPinned
                            )
                          }
                        >
                          {message.isPinned ? (
                            <PinOff className="size-4" />
                          ) : (
                            <Pin className="size-4" />
                          )}
                          {message.isPinned ? "Unpin" : "Pin"}
                        </DropdownMenuItem>
                      )}

                      {canEdit && (
                        <DropdownMenuItem
                          onClick={() =>
                            startEdit(message.id, message.content)
                          }
                          disabled={submittingId === message.id}
                        >
                          <Pencil className="size-4" />
                          Edit
                        </DropdownMenuItem>
                      )}

                      {isMine && (
                        <>
                          {hasPrimaryActions && <DropdownMenuSeparator />}
                          <DropdownMenuItem
                            onClick={() => void handleDelete(message.id)}
                            disabled={submittingId === message.id}
                            className="text-destructive data-highlighted:bg-destructive/10"
                          >
                            <Trash2 className="size-4" />
                            Delete
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              );
            };

            return (
              <div
                key={row.key}
                data-message-id={message.id}
                className={cn(
                  "group flex w-full items-end gap-1.5 sm:gap-2",
                  isMine ? "justify-end" : "justify-start",
                  row.isLast && "message-in",
                  isHighlighted && "rounded-2xl ring-2 ring-primary/70 ring-offset-2"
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

                {isMine && !isDeleted && !isEditing && renderActionMenu()}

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

                  {message.isForwarded && !isDeleted && (
                    <p className="mb-1 flex items-center gap-1 text-[10px] font-medium italic opacity-70">
                      <Forward className="size-3" />
                      Forwarded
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
                        {repliedMessage.messageType === "voice"
                          ? "Voice message"
                          : repliedMessage.content}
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
                  ) : message.messageType === "voice" &&
                    (message.voice || message.localAudioUrl) ? (
                    <VoiceMessagePlayer
                      messageId={message.id}
                      voiceUrl={message.voice?.url}
                      localAudioUrl={message.localAudioUrl}
                      durationMs={message.voice?.durationMs ?? 0}
                      waveform={message.voice?.waveform}
                      isMine={isMine}
                      isSending={message.status === "sending"}
                    />
                  ) : message.attachment || message.localPreviewUrl ? (
                    <div className="space-y-1.5">
                      <MessageAttachmentView
                        attachment={message.attachment}
                        encryptedMedia={message.encryptedMedia}
                        isEncrypted={Boolean(message.isEncrypted)}
                        decryptionError={message.decryptionError}
                        localPreviewUrl={message.localPreviewUrl}
                        isImage={
                          message.messageType === "image" ||
                          Boolean(message.encryptedMedia?.mimeType?.startsWith("image/"))
                        }
                        isMine={isMine}
                        isSending={message.status === "sending"}
                      />
                      {message.content &&
                        message.content !== message.attachment?.fileName && (
                          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                            {message.content}
                          </p>
                        )}
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                      {message.content}
                    </p>
                  )}

                  {message.sharedStatus && !isDeleted && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSharedStatus?.(message.sharedStatus!.statusId)
                      }
                      className={cn(
                        "mt-1.5 block text-left text-xs font-medium underline underline-offset-2 transition-opacity",
                        onOpenSharedStatus
                          ? "cursor-pointer opacity-85 hover:opacity-100"
                          : "cursor-default opacity-80"
                      )}
                    >
                      Shared status from {message.sharedStatus.authorName} (@
                      {message.sharedStatus.authorUsername})
                    </button>
                  )}

                  {reactions.length > 0 && !isDeleted && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {reactions.map((r) => (
                        <button
                          key={r.emoji}
                          type="button"
                          onClick={() =>
                            onToggleReaction &&
                            void onToggleReaction(message.id, r.emoji)
                          }
                          className={cn(
                            "inline-flex cursor-pointer items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] font-medium transition-colors",
                            r.reactedByMe
                              ? "border-primary/60 bg-primary/20 text-foreground"
                              : "border-border/70 bg-surface/80 text-muted-foreground hover:bg-surface"
                          )}
                        >
                          <span>{r.emoji}</span>
                          <span className="tabular-nums">{r.count}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div
                    className={cn(
                      "mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums",
                      isMine
                        ? "text-bubble-out-foreground/65"
                        : "text-muted-foreground"
                    )}
                  >
                    {message.isEncrypted && !isDeleted && (
                      <Lock
                        className="size-2.5 text-emerald-600 dark:text-emerald-400"
                        aria-label="End-to-end encrypted"
                      />
                    )}
                    {message.isPinned && !isDeleted && (
                      <Pin className="size-2.5" aria-label="Pinned" />
                    )}
                    {message.isStarred && !isDeleted && (
                      <Star
                        className="size-2.5 fill-amber-500 text-amber-500"
                        aria-label="Starred"
                      />
                    )}
                    {message.expiresAt && !isDeleted && (
                      <Timer
                        className="size-2.5"
                        aria-label="Disappearing message"
                      />
                    )}
                    {isEdited && <span className="italic">edited</span>}
                    <span>{formatTime(message.createdAt)}</span>
                    {isMine && !isDeleted && (
                      <MessageStatusIcon status={message.status} />
                    )}
                  </div>
                </div>

                {!isMine && !isDeleted && !isEditing && renderActionMenu()}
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
