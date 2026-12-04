"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Users, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { createGroup, getContacts, searchUsers } from "@/lib/api";
import { ChatSearch } from "./ChatSearch";
import type { Chat, PublicUser } from "@/types/chat";
import { cn } from "@/lib/utils";

type CreateGroupModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGroupCreated: (group: Chat) => Promise<void>;
};

const CreateGroupModal = ({
  open,
  onOpenChange,
  onGroupCreated,
}: CreateGroupModalProps) => {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<PublicUser[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    const trimmed = search.trim();

    const timer = setTimeout(async () => {
      setIsLoadingUsers(true);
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
          setIsLoadingUsers(false);
        }
      }
    }, trimmed ? 250 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, search]);

  const resetForm = () => {
    setName("");
    setDescription("");
    setAvatarUrl("");
    setSearch("");
    setSelectedUsers([]);
    setError(null);
  };

  const toggleUser = (user: PublicUser) => {
    setSelectedUsers((prev) => {
      const exists = prev.some((u) => u.id === user.id);
      return exists ? prev.filter((u) => u.id !== user.id) : [...prev, user];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Group name is required");
      return;
    }
    if (selectedUsers.length === 0) {
      setError("Select at least one member");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const group = await createGroup({
        name: trimmedName,
        description: description.trim(),
        avatarUrl: avatarUrl.trim() ? avatarUrl.trim() : null,
        memberIds: selectedUsers.map((u) => u.id),
      });
      await onGroupCreated(group);
      resetForm();
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create group"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        onOpenChange(value);
        if (!value) {
          resetForm();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="size-4 text-muted-foreground" />
            Create group
          </DialogTitle>
          <DialogDescription>
            Name your group and pick the people you want in it.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl border bg-muted/30 p-3">
            <Avatar className="size-12 shrink-0">
              <AvatarImage
                src={avatarUrl.trim() || undefined}
                alt={name || "Group"}
              />
              <AvatarFallback className="bg-primary/20 text-sm font-semibold text-foreground">
                {name.trim()
                  ? name.trim().slice(0, 2).toUpperCase()
                  : "GR"}
              </AvatarFallback>
            </Avatar>

            <div className="flex-1 space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">
                Group name *
              </label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Engineering Team"
                maxLength={120}
                className="h-9 bg-surface"
                required
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">
              Description <span className="font-normal">(optional)</span>
            </label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this group about?"
              rows={2}
              maxLength={500}
              className="resize-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">
              Group avatar URL <span className="font-normal">(optional)</span>
            </label>
            <Input
              type="url"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://example.com/group-avatar.png"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-muted-foreground">
                Members
              </label>
              <span className="text-[11px] font-medium text-muted-foreground">
                {selectedUsers.length} selected
              </span>
            </div>

            {selectedUsers.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedUsers.map((user) => (
                  <Badge
                    key={user.id}
                    variant="secondary"
                    className="flex items-center gap-1 bg-primary/15 py-1 pr-1 text-foreground"
                  >
                    <span>{user.name}</span>
                    <button
                      type="button"
                      onClick={() => toggleUser(user)}
                      className="cursor-pointer rounded-full p-0.5 hover:bg-muted"
                      aria-label={`Remove ${user.name}`}
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}

            <ChatSearch
              value={search}
              onChange={setSearch}
              placeholder="Search users to add..."
            />

            <div className="custom-scrollbar flex max-h-52 flex-col gap-0.5 overflow-y-auto rounded-2xl border p-1">
              {isLoadingUsers ? (
                Array.from({ length: 4 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex items-center gap-2.5 rounded-lg p-2"
                  >
                    <Skeleton className="size-8 shrink-0 rounded-full" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3 w-28 rounded-full" />
                      <Skeleton className="h-2.5 w-16 rounded-full" />
                    </div>
                  </div>
                ))
              ) : users.length > 0 ? (
                users.map((user) => {
                  const isSelected = selectedUsers.some(
                    (u) => u.id === user.id
                  );
                  return (
                    <button
                      key={user.id}
                      type="button"
                      onClick={() => toggleUser(user)}
                      className={cn(
                        "flex cursor-pointer items-center gap-2.5 rounded-lg p-2 text-left transition-colors",
                        isSelected ? "bg-primary/10" : "hover:bg-muted/60"
                      )}
                    >
                      <Avatar className="size-8 shrink-0">
                        <AvatarImage
                          src={user.avatarUrl ?? undefined}
                          alt={user.name}
                        />
                        <AvatarFallback>
                          {user.name.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {user.name}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          @{user.username}
                        </p>
                      </div>

                      {isSelected && (
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                          <Check className="size-3" />
                        </span>
                      )}
                    </button>
                  );
                })
              ) : (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No users found.
                </p>
              )}
            </div>
          </div>

          {error && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                isSubmitting || !name.trim() || selectedUsers.length === 0
              }
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Creating...
                </>
              ) : (
                "Create group"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CreateGroupModal;
