"use client";

import { useState } from "react";
import { Check, Forward, Loader2 } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Chat, Message } from "@/types/chat";
import { cn } from "@/lib/utils";

type ForwardMessageModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  message: Message | null;
  chats: Chat[];
  onForward: (messageId: string, conversationIds: string[]) => Promise<void>;
};

export default function ForwardMessageModal({
  open,
  onOpenChange,
  message,
  chats,
  onForward,
}: ForwardMessageModalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const eligibleChats = chats.filter((chat) => {
    if (
      chat.type === "private" &&
      (chat.relationshipStatus === "blocked" || chat.requestStatus === "rejected")
    ) {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      chat.name.toLowerCase().includes(q) ||
      chat.username.toLowerCase().includes(q)
    );
  });

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.filter((item) => item !== id)
        : prev.length >= 10
          ? prev
          : [...prev, id]
    );
  };

  const handleSubmit = async () => {
    if (!message || selectedIds.length === 0 || busy) return;
    setBusy(true);
    try {
      await onForward(message.id, selectedIds);
      setSelectedIds([]);
      setSearch("");
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setSelectedIds([]);
          setSearch("");
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Forward className="size-4" />
            Forward Message
          </DialogTitle>
          <DialogDescription>
            Choose up to 10 conversations to forward this message to.
          </DialogDescription>
        </DialogHeader>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search conversations..."
          className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/40"
        />

        <div className="custom-scrollbar max-h-72 space-y-1 overflow-y-auto pr-1">
          {eligibleChats.map((chat) => {
            const selected = selectedIds.includes(chat.id);
            const avatarUrl = chat.avatar ?? chat.participant?.avatarUrl ?? null;
            return (
              <button
                key={chat.id}
                type="button"
                onClick={() => toggleId(chat.id)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors",
                  selected ? "bg-primary/15" : "hover:bg-muted/60"
                )}
              >
                <Avatar className="size-9 shrink-0">
                  <AvatarImage src={avatarUrl ?? undefined} alt={chat.name} />
                  <AvatarFallback className="bg-primary/20 text-xs font-semibold">
                    {chat.name.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {chat.name}
                </span>
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full border",
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border"
                  )}
                >
                  {selected && <Check className="size-3" />}
                </span>
              </button>
            );
          })}
          {eligibleChats.length === 0 && (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No conversations available.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={selectedIds.length === 0 || busy}
            onClick={() => void handleSubmit()}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              `Forward (${selectedIds.length})`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
