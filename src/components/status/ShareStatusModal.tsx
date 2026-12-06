"use client";

import { useState } from "react";
import { Check, Loader2, Share2 } from "lucide-react";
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
import type { Chat, StatusItem } from "@/types/chat";
import { cn } from "@/lib/utils";

type ShareStatusModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  status: StatusItem | null;
  chats: Chat[];
  onShare: (status: StatusItem, conversationIds: string[]) => Promise<void>;
};

export default function ShareStatusModal({
  open,
  onOpenChange,
  status,
  chats,
  onShare,
}: ShareStatusModalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    setError(null);
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.filter((item) => item !== id)
        : prev.length >= 10
          ? prev
          : [...prev, id]
    );
  };

  const resetAndClose = () => {
    setSelectedIds([]);
    setSearch("");
    setError(null);
    onOpenChange(false);
  };

  const handleSubmit = async () => {
    if (!status || selectedIds.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onShare(status, selectedIds);
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to share status");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) {
          resetAndClose();
          return;
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Share2 className="size-4" />
            Share Status
          </DialogTitle>
          <DialogDescription>
            Choose one or more conversations to share this Status post to.
          </DialogDescription>
        </DialogHeader>

        {status && (
          <div className="rounded-xl border border-border bg-muted/40 px-3 py-2.5 text-xs">
            <p className="font-semibold text-foreground">
              {status.author.name}{" "}
              <span className="font-normal text-muted-foreground">
                @{status.author.username}
              </span>
            </p>
            <p className="mt-1 line-clamp-2 text-muted-foreground">
              {status.type === "image"
                ? status.textContent?.trim() || "Photo status"
                : status.textContent}
            </p>
          </div>
        )}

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

        {error && (
          <p className="text-xs font-medium text-destructive">{error}</p>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={resetAndClose}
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
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : (
              <Share2 className="mr-1.5 size-4" />
            )}
            Share{selectedIds.length > 0 ? ` (${selectedIds.length})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
