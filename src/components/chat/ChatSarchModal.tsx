"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New Chat</DialogTitle>

          <DialogDescription>
            {search.trim()
              ? "Search results"
              : "Recent contacts or search for a user to start a conversation."}
          </DialogDescription>
        </DialogHeader>

        <ChatSearch
          value={search}
          onChange={setSearch}
          placeholder="Search by name or username..."
        />

        {error && (
          <p className="text-xs text-destructive">{error}</p>
        )}

        <div className="flex max-h-80 flex-col gap-1 overflow-y-auto">
          {isLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Loading...
            </p>
          ) : users.length > 0 ? (
            users.map((user) => (
              <button
                key={user.id}
                onClick={() => void handleSelect(user)}
                disabled={selectingId === user.id}
                className="flex cursor-pointer items-center gap-3 rounded-lg p-3 text-left transition-colors hover:bg-muted disabled:opacity-50"
              >
                <div className="relative shrink-0">
                  <Avatar className="size-10">
                    <AvatarImage
                      src={user.avatarUrl ?? undefined}
                      alt={user.name}
                    />
                    <AvatarFallback>
                      {user.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  {user.online && (
                    <span className="absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-background bg-green-500" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{user.name}</p>

                  <p className="text-xs text-muted-foreground">
                    @{user.username}
                  </p>
                </div>
              </button>
            ))
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No users found.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ChatSarchModal;
