"use client";

import { useEffect, useState } from "react";
import { Loader2, MessageCircle, SearchX } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { getContacts, searchUsers } from "@/lib/api";
import { ChatSearch } from "./ChatSearch";
import type { ChatSarchModalProps, PublicUser } from "@/types/chat";

const ChatSarchModal = ({
  open,
  onOpenChange,
  onSelectUser,
}: ChatSarchModalProps) => {
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectingId, setSelectingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    const trimmed = search.trim();

    const timer = setTimeout(async () => {
      setIsLoading(true);
      setError(null);
      try {
        const result = trimmed
          ? await searchUsers(trimmed, 20)
          : await getContacts();
        if (!cancelled) {
          setUsers(result);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load users"
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }, trimmed ? 250 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, search]);

  const handleSelect = async (user: PublicUser) => {
    setSelectingId(user.id);
    setError(null);
    try {
      await onSelectUser(user);
      setSearch("");
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to start conversation"
      );
    } finally {
      setSelectingId(null);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        onOpenChange(value);

        if (!value) {
          setSearch("");
          setError(null);
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageCircle className="size-4 text-muted-foreground" />
            New chat
          </DialogTitle>

          <DialogDescription>
            {search.trim()
              ? "Search results"
              : "Recent contacts or search for someone to start a conversation."}
          </DialogDescription>
        </DialogHeader>

        <ChatSearch
          value={search}
          onChange={setSearch}
          placeholder="Search by name or username..."
        />

        {error && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}

        <div className="custom-scrollbar -mx-1 flex max-h-[50vh] flex-col gap-0.5 overflow-y-auto px-1">
          {isLoading ? (
            Array.from({ length: 5 }).map((_, index) => (
              <div
                key={index}
                className="flex items-center gap-3 rounded-xl p-2.5"
              >
                <Skeleton className="size-10 shrink-0 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-32 rounded-full" />
                  <Skeleton className="h-2.5 w-20 rounded-full" />
                </div>
              </div>
            ))
          ) : users.length > 0 ? (
            users.map((user) => (
              <button
                key={user.id}
                onClick={() => void handleSelect(user)}
                disabled={selectingId === user.id}
                className="flex cursor-pointer items-center gap-3 rounded-xl p-2.5 text-left transition-colors hover:bg-muted disabled:opacity-50"
              >
                <div className="relative shrink-0">
                  <Avatar className="size-10">
                    <AvatarImage
                      src={user.avatarUrl ?? undefined}
                      alt={user.name}
                    />
                    <AvatarFallback className="bg-primary/20 text-foreground">
                      {user.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  {user.online && (
                    <span className="absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-surface bg-emerald-500" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{user.name}</p>

                  <p className="truncate text-xs text-muted-foreground">
                    @{user.username}
                  </p>
                </div>

                {selectingId === user.id ? (
                  <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                ) : (
                  <MessageCircle className="size-4 shrink-0 text-muted-foreground/60" />
                )}
              </button>
            ))
          ) : (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="flex size-12 items-center justify-center rounded-2xl bg-muted">
                <SearchX className="size-5 text-muted-foreground" />
              </div>
              <p className="mt-3 text-sm font-semibold">No users found</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Try a different name or username.
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ChatSarchModal;
