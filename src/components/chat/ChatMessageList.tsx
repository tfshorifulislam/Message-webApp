"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Pencil, Reply, Trash2, X } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ChatMessageListProps } from "@/types/chat";

const ChatMessageList = ({
  messages,
  currentUserId,
  isGroup = false,
  participants = [],
  isLoading = false,
  onEditMessage,
  onDeleteMessage,
  onReplyMessage,
}: ChatMessageListProps) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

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
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <p className="text-sm text-muted-foreground">Loading messages...</p>
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <p className="text-sm text-muted-foreground">
          No messages yet. Say hello!
        </p>
      </div>
    );
  }

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="flex flex-col gap-3 p-3 sm:gap-4 sm:p-5">
        {messages.map((message) => {
          const isMine = message.senderId === currentUserId;
          const isDeleted = Boolean(message.deletedAt);
          const isEdited =
            !isDeleted && message.updatedAt !== message.createdAt;
          const isEditing = editingId === message.id;
          const senderName =
            isGroup && !isMine
              ? participants.find((p) => p.id === message.senderId)?.name ||
                "Member"
              : null;
          const repliedMessage = message.replyToId
            ? messages.find((m) => m.id === message.replyToId)
            : null;

          return (
            <div
              key={message.id}
              className={`group flex items-center gap-1.5 sm:gap-2 ${
                isMine ? "justify-end" : "justify-start"
              }`}
            >
              {isMine && !isDeleted && !isEditing && (
                <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition-opacity md:gap-1 md:opacity-0 md:group-hover:opacity-100">
                  {onReplyMessage && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7 cursor-pointer text-muted-foreground hover:text-foreground"
                      onClick={() => onReplyMessage(message)}
                      aria-label="Reply to message"
                    >
                      <Reply className="size-3.5" />
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 cursor-pointer text-muted-foreground hover:text-foreground"
                    onClick={() => startEdit(message.id, message.content)}
                    disabled={submittingId === message.id}
                    aria-label="Edit message"
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 cursor-pointer text-muted-foreground hover:text-destructive"
                    onClick={() => handleDelete(message.id)}
                    disabled={submittingId === message.id}
                    aria-label="Delete message"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              )}

              <div
                className={`min-w-0 max-w-[82%] rounded-2xl px-3 py-2 sm:max-w-[75%] sm:px-4 sm:py-3 ${
                  isMine
                    ? "rounded-tr-sm bg-primary text-primary-foreground"
                    : "rounded-tl-sm bg-muted"
                }`}
              >
                {senderName && (
                  <p className="mb-1 text-xs font-semibold text-primary">
                    {senderName}
                  </p>
                )}

                {repliedMessage && (
                  <div
                    className={`mb-1.5 rounded-md border-l-2 px-2 py-1 text-xs ${
                      isMine
                        ? "border-primary-foreground/60 bg-primary-foreground/10"
                        : "border-primary/60 bg-background/60"
                    }`}
                  >
                    <p className="truncate opacity-80">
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
                      className="h-8 bg-background text-foreground"
                      autoFocus
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="secondary"
                      className="size-8 shrink-0 cursor-pointer"
                      onClick={() => void saveEdit(message.id)}
                      disabled={submittingId === message.id || !editValue.trim()}
                      aria-label="Save edit"
                    >
                      <Check className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8 shrink-0 cursor-pointer"
                      onClick={cancelEdit}
                      aria-label="Cancel edit"
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                ) : (
                  <p
                    className={`break-words text-sm ${
                      isDeleted ? "italic opacity-70" : ""
                    }`}
                  >
                    {message.content}
                  </p>
                )}

                <div
                  className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                    isMine ? "opacity-70" : "text-muted-foreground"
                  }`}
                >
                  {isEdited && <span>(edited)</span>}

                  <span>
                    {new Date(message.createdAt).toLocaleTimeString("en-US", {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>

                  {isMine && !isDeleted && (
                    <span
                      className={
                        message.status === "read" ? "text-sky-300" : undefined
                      }
                    >
                      {message.status === "read"
                        ? "✓✓"
                        : message.status === "delivered"
                          ? "✓✓"
                          : "✓"}
                    </span>
                  )}
                </div>
              </div>

              {!isMine && !isDeleted && onReplyMessage && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0 cursor-pointer text-muted-foreground opacity-80 transition-opacity hover:text-foreground md:opacity-0 md:group-hover:opacity-100"
                  onClick={() => onReplyMessage(message)}
                  aria-label="Reply to message"
                >
                  <Reply className="size-3.5" />
                </Button>
              )}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
    </ScrollArea>
  );
};

export default ChatMessageList;
