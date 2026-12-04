"use client";

import { useEffect, useState } from "react";
import {
  Crown,
  LogOut,
  Pencil,
  Phone,
  Shield,
  ShieldOff,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  addGroupMembers,
  deleteGroup,
  getContacts,
  leaveGroup,
  removeGroupMember,
  searchUsers,
  updateGroup,
  updateGroupMemberRole,
} from "@/lib/api";
import { ChatSearch } from "./ChatSearch";
import type {
  CallType,
  Chat,
  ConversationParticipant,
  ConversationRole,
  PublicUser,
} from "@/types/chat";
import { cn } from "@/lib/utils";

type GroupDetailsModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chat: Chat;
  currentUserId: string;
  participants: ConversationParticipant[];
  onGroupUpdated: (updated: Chat) => void;
  onParticipantsUpdated: (participants: ConversationParticipant[]) => void;
  onGroupRemoved: (conversationId: string) => void;
  onStartCall?: (callType: CallType) => void;
  callDisabled?: boolean;
};

const GroupDetailsModal = ({
  open,
  onOpenChange,
  chat,
  currentUserId,
  participants,
  onGroupUpdated,
  onParticipantsUpdated,
  onGroupRemoved,
  onStartCall,
  callDisabled = false,
}: GroupDetailsModalProps) => {
  const currentParticipant = participants.find((p) => p.id === currentUserId);
  const isAdmin =
    (currentParticipant?.role ?? chat.currentUserRole) === "admin";

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(chat.name);
  const [editDescription, setEditDescription] = useState(chat.description);
  const [editAvatarUrl, setEditAvatarUrl] = useState(chat.avatar ?? "");

  const [showAddMembers, setShowAddMembers] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [availableUsers, setAvailableUsers] = useState<PublicUser[]>([]);
  const [selectedToAdd, setSelectedToAdd] = useState<PublicUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  const [selectedMemberProfile, setSelectedMemberProfile] =
    useState<ConversationParticipant | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { type: "remove"; user: ConversationParticipant }
    | { type: "leave" }
    | { type: "delete" }
    | null
  >(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      // Reset the editable draft each time the sheet is opened.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEditName(chat.name);
      setEditDescription(chat.description);
      setEditAvatarUrl(chat.avatar ?? "");
      setIsEditing(false);
      setShowAddMembers(false);
      setSelectedToAdd([]);
      setSelectedMemberProfile(null);
      setConfirmAction(null);
      setError(null);
    }
  }, [open, chat.id, chat.name, chat.description, chat.avatar]);

  useEffect(() => {
    if (!open || !showAddMembers || !isAdmin) return;

    let cancelled = false;
    const trimmed = userSearch.trim();

    const timer = setTimeout(async () => {
      setLoadingUsers(true);
      try {
        const result = trimmed
          ? await searchUsers(trimmed, 20)
          : await getContacts();
        if (!cancelled) {
          const existingIds = new Set(participants.map((p) => p.id));
          setAvailableUsers(result.filter((u) => !existingIds.has(u.id)));
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load users"
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingUsers(false);
        }
      }
    }, trimmed ? 250 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, showAddMembers, isAdmin, userSearch, participants]);

  const admins = participants.filter((p) => p.role === "admin");

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) {
      setError("Group name cannot be empty");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const updated = await updateGroup(chat.id, {
        name: editName.trim(),
        description: editDescription.trim(),
        avatarUrl: editAvatarUrl.trim() ? editAvatarUrl.trim() : null,
      });
      onGroupUpdated(updated);
      setIsEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update group");
    } finally {
      setBusy(false);
    }
  };

  const handleAddMembers = async () => {
    if (selectedToAdd.length === 0) return;

    setBusy(true);
    setError(null);
    try {
      const updatedList = await addGroupMembers(
        chat.id,
        selectedToAdd.map((u) => u.id)
      );
      onParticipantsUpdated(updatedList);
      setSelectedToAdd([]);
      setShowAddMembers(false);
      setUserSearch("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add members");
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (
    userId: string,
    nextRole: ConversationRole
  ) => {
    setBusy(true);
    setError(null);
    try {
      const updatedList = await updateGroupMemberRole(
        chat.id,
        userId,
        nextRole
      );
      onParticipantsUpdated(updatedList);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update member role"
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!confirmAction) return;

    setBusy(true);
    setError(null);
    try {
      if (confirmAction.type === "remove") {
        await removeGroupMember(chat.id, confirmAction.user.id);
        onParticipantsUpdated(
          participants.filter((p) => p.id !== confirmAction.user.id)
        );
        setConfirmAction(null);
      } else if (confirmAction.type === "leave") {
        await leaveGroup(chat.id);
        onGroupRemoved(chat.id);
        onOpenChange(false);
      } else if (confirmAction.type === "delete") {
        await deleteGroup(chat.id);
        onGroupRemoved(chat.id);
        onOpenChange(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <Users className="size-4 text-muted-foreground" />
            Group details
          </SheetTitle>
          <SheetDescription>
            {participants.length || chat.memberCount} members · Created{" "}
            {new Date(chat.createdAt).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          </SheetDescription>
        </SheetHeader>

        <SheetBody>
          {error && (
            <div className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          )}

          {/* Group Header / Edit Form */}
          {isEditing ? (
            <form
              onSubmit={handleSaveEdit}
              className="space-y-3 rounded-2xl border bg-muted/30 p-3"
            >
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">
                  Group name
                </label>
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={120}
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">
                  Description
                </label>
                <Textarea
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  rows={2}
                  maxLength={500}
                  className="resize-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">
                  Avatar URL
                </label>
                <Input
                  type="url"
                  value={editAvatarUrl}
                  onChange={(e) => setEditAvatarUrl(e.target.value)}
                  placeholder="https://example.com/avatar.png"
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsEditing(false)}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={busy}>
                  {busy ? "Saving..." : "Save"}
                </Button>
              </div>
            </form>
          ) : (
            <div className="rounded-2xl border bg-muted/30 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <Avatar className="size-14 shrink-0">
                    <AvatarImage src={chat.avatar ?? undefined} alt={chat.name} />
                    <AvatarFallback className="bg-primary/20 text-base font-semibold text-foreground">
                      {chat.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <h4 className="truncate text-base font-semibold">
                      {chat.name}
                    </h4>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      {chat.description || "No description"}
                    </p>
                    <p className="mt-1.5 truncate text-[11px] text-muted-foreground">
                      Admins: {admins.map((a) => a.name).join(", ") || "—"}
                    </p>
                  </div>
                </div>

                {isAdmin && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 cursor-pointer rounded-full"
                    onClick={() => setIsEditing(true)}
                    aria-label="Edit group"
                    title="Edit group"
                  >
                    <Pencil className="size-4" />
                  </Button>
                )}
              </div>

              {onStartCall && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 cursor-pointer gap-1.5 rounded-full bg-surface"
                    disabled={callDisabled}
                    onClick={() => onStartCall("audio")}
                  >
                    <Phone className="size-3.5" />
                    Audio call
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 cursor-pointer gap-1.5 rounded-full bg-surface"
                    disabled={callDisabled}
                    onClick={() => onStartCall("video")}
                  >
                    <Video className="size-3.5" />
                    Video call
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Confirmation Banner */}
          {confirmAction && (
            <div className="space-y-2 rounded-2xl border border-destructive/40 bg-destructive/5 p-3">
              <p className="text-xs font-medium">
                {confirmAction.type === "remove" &&
                  `Remove ${confirmAction.user.name} from this group?`}
                {confirmAction.type === "leave" &&
                  "Are you sure you want to leave this group?"}
                {confirmAction.type === "delete" &&
                  "Delete this group permanently for all members? This cannot be undone."}
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmAction(null)}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => void handleConfirm()}
                  disabled={busy}
                >
                  {busy ? "Processing..." : "Confirm"}
                </Button>
              </div>
            </div>
          )}

          {/* Member Profile Preview */}
          {selectedMemberProfile && (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-muted/60 p-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative shrink-0">
                  <Avatar className="size-10">
                    <AvatarImage
                      src={selectedMemberProfile.avatarUrl ?? undefined}
                      alt={selectedMemberProfile.name}
                    />
                    <AvatarFallback>
                      {selectedMemberProfile.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  {selectedMemberProfile.online && (
                    <span className="absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-surface bg-emerald-500" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {selectedMemberProfile.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    @{selectedMemberProfile.username} ·{" "}
                    {selectedMemberProfile.online
                      ? "Online"
                      : `Last seen ${new Date(
                          selectedMemberProfile.lastSeen
                        ).toLocaleTimeString("en-US", {
                          hour: "numeric",
                          minute: "2-digit",
                        })}`}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-7 cursor-pointer rounded-full"
                onClick={() => setSelectedMemberProfile(null)}
                aria-label="Close member profile"
              >
                <X className="size-3.5" />
              </Button>
            </div>
          )}

          {/* Add Members Section (Admin only) */}
          {isAdmin && showAddMembers && (
            <div className="space-y-2 rounded-2xl border p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Add members</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-7 cursor-pointer rounded-full"
                  onClick={() => {
                    setShowAddMembers(false);
                    setSelectedToAdd([]);
                  }}
                  aria-label="Close add members"
                >
                  <X className="size-3.5" />
                </Button>
              </div>

              {selectedToAdd.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {selectedToAdd.map((u) => (
                    <Badge key={u.id} variant="secondary" className="gap-1">
                      {u.name}
                      <button
                        type="button"
                        className="cursor-pointer"
                        onClick={() =>
                          setSelectedToAdd((prev) =>
                            prev.filter((item) => item.id !== u.id)
                          )
                        }
                        aria-label={`Remove ${u.name}`}
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}

              <ChatSearch
                value={userSearch}
                onChange={setUserSearch}
                placeholder="Search users to add..."
              />

              <div className="custom-scrollbar max-h-40 space-y-1 overflow-y-auto">
                {loadingUsers ? (
                  <p className="py-3 text-center text-xs text-muted-foreground">
                    Loading...
                  </p>
                ) : availableUsers.length > 0 ? (
                  availableUsers.map((user) => {
                    const isPicked = selectedToAdd.some(
                      (u) => u.id === user.id
                    );
                    return (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() =>
                          setSelectedToAdd((prev) =>
                            isPicked
                              ? prev.filter((u) => u.id !== user.id)
                              : [...prev, user]
                          )
                        }
                        className={cn(
                          "flex w-full cursor-pointer items-center gap-2 rounded-lg p-2 text-left text-xs transition-colors",
                          isPicked ? "bg-primary/10" : "hover:bg-muted/60"
                        )}
                      >
                        <Avatar className="size-7">
                          <AvatarImage src={user.avatarUrl ?? undefined} />
                          <AvatarFallback>
                            {user.name.slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{user.name}</p>
                          <p className="truncate text-muted-foreground">
                            @{user.username}
                          </p>
                        </div>
                        {isPicked && (
                          <span className="size-2 rounded-full bg-primary" />
                        )}
                      </button>
                    );
                  })
                ) : (
                  <p className="py-3 text-center text-xs text-muted-foreground">
                    No users available to add.
                  </p>
                )}
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || selectedToAdd.length === 0}
                  onClick={() => void handleAddMembers()}
                >
                  {busy ? "Adding..." : `Add (${selectedToAdd.length})`}
                </Button>
              </div>
            </div>
          )}

          {/* Members List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h5 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Members · {participants.length}
              </h5>
              {isAdmin && !showAddMembers && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 cursor-pointer gap-1 text-xs"
                  onClick={() => setShowAddMembers(true)}
                >
                  <UserPlus className="size-3.5" />
                  Add members
                </Button>
              )}
            </div>

            <div className="custom-scrollbar max-h-72 space-y-0.5 overflow-y-auto rounded-2xl border p-1">
              {participants.map((member) => {
                const isSelf = member.id === currentUserId;
                return (
                  <div
                    key={member.id}
                    className="flex items-center justify-between gap-2 rounded-xl p-2 transition-colors hover:bg-muted/50"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedMemberProfile(member)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                    >
                      <div className="relative shrink-0">
                        <Avatar className="size-9">
                          <AvatarImage
                            src={member.avatarUrl ?? undefined}
                            alt={member.name}
                          />
                          <AvatarFallback>
                            {member.name.slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        {member.online && (
                          <span className="absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-surface bg-emerald-500" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-medium">
                            {member.name}
                            {isSelf ? " (You)" : ""}
                          </span>
                          {member.role === "admin" && (
                            <Badge
                              variant="secondary"
                              className="h-4 gap-0.5 bg-primary/15 px-1.5 text-[10px] text-foreground"
                            >
                              <Crown className="size-2.5" />
                              Admin
                            </Badge>
                          )}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          @{member.username}
                        </p>
                      </div>
                    </button>

                    {isAdmin && !isSelf && (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="size-7 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
                          disabled={busy}
                          onClick={() =>
                            void handleRoleChange(
                              member.id,
                              member.role === "admin" ? "member" : "admin"
                            )
                          }
                          title={
                            member.role === "admin"
                              ? "Demote to member"
                              : "Promote to admin"
                          }
                          aria-label={
                            member.role === "admin"
                              ? "Demote to member"
                              : "Promote to admin"
                          }
                        >
                          {member.role === "admin" ? (
                            <ShieldOff className="size-3.5" />
                          ) : (
                            <Shield className="size-3.5" />
                          )}
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="size-7 cursor-pointer rounded-full text-muted-foreground hover:text-destructive"
                          disabled={busy}
                          onClick={() =>
                            setConfirmAction({ type: "remove", user: member })
                          }
                          title="Remove member"
                          aria-label="Remove member"
                        >
                          <UserMinus className="size-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </SheetBody>

        <SheetFooter className="justify-between">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="cursor-pointer gap-1.5 text-destructive hover:text-destructive"
            disabled={busy}
            onClick={() => setConfirmAction({ type: "leave" })}
          >
            <LogOut className="size-3.5" />
            Leave group
          </Button>

          {isAdmin && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="cursor-pointer gap-1.5"
              disabled={busy}
              onClick={() => setConfirmAction({ type: "delete" })}
            >
              <Trash2 className="size-3.5" />
              Delete group
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
};

export default GroupDetailsModal;
