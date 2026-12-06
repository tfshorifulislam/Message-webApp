"use client";

import { useEffect, useState } from "react";
import { Loader2, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getStarredMessages } from "@/lib/api";
import type { Chat, Message } from "@/types/chat";

type StarredMessagesModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chats: Chat[];
  onSelectConversation: (conversationId: string) => void;
  onUnstar: (messageId: string) => Promise<void>;
};

export default function StarredMessagesModal({
  open,
  onOpenChange,
  chats,
  onSelectConversation,
  onUnstar,
}: StarredMessagesModalProps) {
  const [items, setItems] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    void getStarredMessages()
      .then((res) => {
        if (active) setItems(res);
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const chatMap = new Map(chats.map((c) => [c.id, c.name]));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Star className="size-4 fill-amber-500 text-amber-500" />
            Starred Messages
          </DialogTitle>
          <DialogDescription>
            Important messages you starred across your conversations.
          </DialogDescription>
        </DialogHeader>

        <div className="custom-scrollbar max-h-80 space-y-2 overflow-y-auto pr-1">
          {loading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : items.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No starred messages yet.
            </p>
          ) : (
            items.map((msg) => (
              <div
                key={msg.id}
                className="flex items-start gap-2 rounded-xl border border-border bg-surface-muted/40 p-3"
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectConversation(msg.conversationId);
                    onOpenChange(false);
                  }}
                  className="min-w-0 flex-1 cursor-pointer text-left"
                >
                  <p className="text-[11px] font-semibold text-primary">
                    {chatMap.get(msg.conversationId) || "Conversation"} ·{" "}
                    {new Date(msg.createdAt).toLocaleDateString()}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-sm text-foreground">
                    {msg.messageType === "voice"
                      ? "Voice message"
                      : msg.attachment?.fileName || msg.content}
                  </p>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={async () => {
                    await onUnstar(msg.id);
                    setItems((prev) => prev.filter((item) => item.id !== msg.id));
                  }}
                  aria-label="Remove star"
                  title="Unstar"
                  className="shrink-0 cursor-pointer text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
