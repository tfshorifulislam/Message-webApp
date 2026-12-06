"use client";

import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  AtSign,
  Ban,
  Bell,
  BellOff,
  CalendarDays,
  Check,
  Crown,
  ExternalLink,
  FileText,
  ImageIcon,
  Link2,
  LogOut,
  MessageCircle,
  MoreVertical,
  Pencil,
  Phone,
  Pin,
  PinOff,
  Shield,
  ShieldOff,
  Trash2,
  UserMinus,
  UserPlus,
  Video,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  addGroupMembers,
  deleteGroup,
  getContacts,
  getUserByUsername,
  leaveGroup,
  removeGroupMember,
  resolveAttachmentUrl,
  searchUsers,
  updateGroup,
  updateGroupMemberRole,
} from "@/lib/api";
import { formatAttachmentSize } from "@/lib/imageCompression";
import { ChatSearch } from "./ChatSearch";
import UserStatusHistory from "@/components/status/UserStatusHistory";
import type {
  CallType,
  Chat,
  ConversationParticipant,
  ConversationRole,
  Message,
  PublicUser,
} from "@/types/chat";
import { cn } from "@/lib/utils";
import {
  getCallDisabledReasonForChat,
  isPrivateChatBlocked,
  isPrivateChatPendingRequest,
} from "@/lib/messageRequest";

type ConversationDetailsSidebarProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chat: Chat;
  currentUserId: string;
  messages?: Message[];
  participants?: ConversationParticipant[];
  isLoadingMessages?: boolean;
  onTogglePin: (conversationId: string, pinned: boolean) => Promise<void>;
  onToggleMute?: (conversationId: string, muted: boolean) => Promise<void>;
  onGroupUpdated: (updated: Chat) => void;
  onParticipantsUpdated: (participants: ConversationParticipant[]) => void;
  onGroupRemoved: (conversationId: string) => void;
  onBlockUser?: (userId: string) => Promise<void>;
  onUnblockUser?: (userId: string) => Promise<void>;
  onStartCall?: (callType: CallType) => void;
  callDisabled?: boolean;
};

type MediaTab = "media" | "files" | "links";

type ConfirmAction =
  | { type: "remove"; user: ConversationParticipant }
  | { type: "leave" }
  | { type: "delete" }
  | { type: "block" }
  | { type: "unblock" }
  | null;

function getInitials(name: string): string {
  return name.slice(0, 2).toUpperCase();
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

function getFileName(value: string): string {
  const trimmed = value.trim();
  if (!isHttpUrl(trimmed)) return trimmed || "File";
  try {
    const url = new URL(trimmed);
    const name = decodeURIComponent(
      url.pathname.split("/").filter(Boolean).pop() ?? ""
    );
    return name || url.hostname;
  } catch {
    return trimmed;
  }
}

function extractUrls(value: string): string[] {
  return value.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatLastSeen(iso?: string | null): string {
  if (!iso) return "Last seen recently";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Last seen recently";
  return `Last seen ${date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

function ProfileAction({
  icon: Icon,
  label,
  onClick,
  disabled = false,
  primary = false,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="group flex w-[68px] cursor-pointer flex-col items-center gap-1.5 outline-none disabled:cursor-not-allowed disabled:opacity-40"
    >
      <span
        className={cn(
          "flex size-11 items-center justify-center rounded-full transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring/60",
          primary
            ? "bg-primary text-primary-foreground group-hover:bg-primary/90"
            : "bg-muted text-foreground group-hover:bg-muted/70"
        )}
      >
        <Icon className="size-5" />
      </span>
      <span className="text-[11px] font-medium text-muted-foreground group-hover:text-foreground">
        {label}
      </span>
    </button>
  );
}

function SectionTitle({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 pb-1 pt-3">
      <h3 className="text-[13px] font-semibold">{children}</h3>
      {action}
    </div>
  );
}

function DetailRow({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <Icon className="size-[18px] shrink-0 text-muted-foreground" />
      <span className="shrink-0 text-sm text-muted-foreground">{label}</span>
      <span className="ml-auto min-w-0 truncate text-right text-sm">
        {value}
      </span>
    </div>
  );
}

function RowButton({
  icon: Icon,
  label,
  onClick,
  disabled = false,
  destructive = false,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-50",
        destructive && "text-destructive"
      )}
    >
      <Icon
        className={cn(
          "size-[18px] shrink-0",
          destructive ? "text-destructive" : "text-muted-foreground"
        )}
      />
      <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
    </button>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-5" />
      </div>
      <p className="mt-3 text-sm font-medium">{title}</p>
      <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-muted-foreground">
        {description}
      </p>
    </div>
  );
}

function MediaThumb({ message }: { message: Message }) {
  const [failed, setFailed] = useState(false);
  const url = message.attachment?.url
    ? resolveAttachmentUrl(message.attachment.url)
    : isHttpUrl(message.content)
      ? message.content
      : null;
  const isVideo = message.attachment?.mimeType?.startsWith("video/");

  if (url && !failed) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="group relative aspect-square overflow-hidden rounded-sm bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {isVideo ? (
          <video
            src={url}
            preload="metadata"
            className="h-full w-full object-cover"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={message.attachment?.fileName || "Shared media"}
            loading="lazy"
            className="h-full w-full object-cover"
            onError={() => setFailed(true)}
          />
        )}
        <span className="absolute inset-0 bg-black/0 transition-colors group-hover:bg-black/10" />
      </a>
    );
  }

  return (
    <div className="flex aspect-square items-center justify-center rounded-sm bg-muted text-muted-foreground">
      <ImageIcon className="size-4" />
    </div>
  );
}

const ConversationDetailsSidebar = ({
  open,
  onOpenChange,
  chat,
  currentUserId,
  messages = [],
  participants = [],
  isLoadingMessages = false,
  onTogglePin,
  onToggleMute,
  onGroupUpdated,
  onParticipantsUpdated,
  onGroupRemoved,
  onBlockUser,
  onUnblockUser,
  onStartCall,
  callDisabled = false,
}: ConversationDetailsSidebarProps) => {
  const isGroup = chat.type === "group";
  const isBlocked = isPrivateChatBlocked(chat);
  const isPendingRequest = isPrivateChatPendingRequest(chat);
  const blockedByMe = Boolean(isBlocked && chat.blockedBy === currentUserId);
  const effectiveCallDisabled =
    callDisabled || isBlocked || isPendingRequest || Boolean(getCallDisabledReasonForChat(chat));
  const currentParticipant = participants.find((p) => p.id === currentUserId);
  const isAdmin =
    (currentParticipant?.role ?? chat.currentUserRole) === "admin";
  const admins = participants.filter((p) => p.role === "admin");
  const memberCount = participants.length || chat.memberCount;
  const onlineCount = participants.filter((p) => p.online).length;
  const avatarUrl = chat.avatar ?? chat.participant?.avatarUrl ?? null;
  const isOnline = !isGroup && !isBlocked && chat.online;
  const statusText = isGroup
    ? `${memberCount} member${memberCount === 1 ? "" : "s"}${
        onlineCount > 0 ? `, ${onlineCount} online` : ""
      }`
    : isBlocked
      ? blockedByMe
        ? "Blocked by you"
        : "Blocked"
      : isOnline
        ? "Online"
        : formatLastSeen(chat.participant?.lastSeen);

  const [bio, setBio] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(chat.name);
  const [editDescription, setEditDescription] = useState(chat.description);
  const [editAvatarUrl, setEditAvatarUrl] = useState(chat.avatar ?? "");

  const [showAddMembers, setShowAddMembers] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [availableUsers, setAvailableUsers] = useState<PublicUser[]>([]);
  const [selectedToAdd, setSelectedToAdd] = useState<PublicUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [mediaTab, setMediaTab] = useState<MediaTab>("media");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      // Reset the panel drafts each time it is opened.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setBio("");
      setEditName(chat.name);
      setEditDescription(chat.description);
      setEditAvatarUrl(chat.avatar ?? "");
      setIsEditing(false);
      setShowAddMembers(false);
      setSelectedToAdd([]);
      setUserSearch("");
      setAvailableUsers([]);
      setConfirmAction(null);
      setMediaTab("media");
      setError(null);
    }
  }, [open, chat.id, chat.name, chat.description, chat.avatar]);

  useEffect(() => {
    if (!open || isGroup || !chat.username) return;

    let cancelled = false;
    getUserByUsername(chat.username)
      .then((user) => {
        if (!cancelled) setBio(user.bio?.trim() ?? "");
      })
      .catch(() => {
        if (!cancelled) setBio("");
      });

    return () => {
      cancelled = true;
    };
  }, [open, isGroup, chat.username]);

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

  const sharedMedia = useMemo(
    () =>
      messages.filter(
        (message) =>
          !message.deletedAt &&
          (message.messageType === "image" ||
            message.attachment?.mimeType?.startsWith("image/") ||
            message.attachment?.mimeType?.startsWith("video/"))
      ),
    [messages]
  );

  const sharedFiles = useMemo(
    () =>
      messages.filter(
        (message) =>
          !message.deletedAt &&
          message.messageType === "file" &&
          !message.attachment?.mimeType?.startsWith("video/")
      ),
    [messages]
  );

  const sharedLinks = useMemo(() => {
    const links: { id: string; url: string; createdAt: string }[] = [];
    for (const message of messages) {
      if (message.deletedAt || message.messageType !== "text") continue;
      extractUrls(message.content).forEach((url, index) => {
        links.push({
          id: `${message.id}-${index}`,
          url,
          createdAt: message.createdAt,
        });
      });
    }
    return links;
  }, [messages]);

  const mediaTabs: { id: MediaTab; label: string; count: number }[] = [
    { id: "media", label: "Media", count: sharedMedia.length },
    { id: "files", label: "Files", count: sharedFiles.length },
    { id: "links", label: "Links", count: sharedLinks.length },
  ];

  const handleTogglePin = async () => {
    setBusy(true);
    setError(null);
    try {
      await onTogglePin(chat.id, !chat.pinned);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update pin");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMute = async () => {
    if (!onToggleMute) return;
    setBusy(true);
    setError(null);
    try {
      await onToggleMute(chat.id, !chat.muted);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update mute preference"
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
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
        setConfirmAction(null);
        onGroupRemoved(chat.id);
        onOpenChange(false);
      } else if (confirmAction.type === "delete") {
        await deleteGroup(chat.id);
        setConfirmAction(null);
        onGroupRemoved(chat.id);
        onOpenChange(false);
      } else if (confirmAction.type === "block" && chat.participant && onBlockUser) {
        await onBlockUser(chat.participant.id);
        setConfirmAction(null);
      } else if (
        confirmAction.type === "unblock" &&
        chat.participant &&
        onUnblockUser
      ) {
        await onUnblockUser(chat.participant.id);
        setConfirmAction(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  const confirmTitle =
    confirmAction?.type === "remove"
      ? `Remove ${confirmAction.user.name}?`
      : confirmAction?.type === "leave"
        ? "Leave group?"
        : confirmAction?.type === "block"
          ? `Block ${chat.name}?`
          : confirmAction?.type === "unblock"
            ? `Unblock ${chat.name}?`
            : "Delete group?";

  const confirmDescription =
    confirmAction?.type === "remove"
      ? "They will no longer be able to send or receive messages in this group."
      : confirmAction?.type === "leave"
        ? "You will stop receiving messages from this group."
        : confirmAction?.type === "block"
          ? "They will not be able to message you, call you, or see your online status or last seen."
          : confirmAction?.type === "unblock"
            ? "You and this user will be able to message and call each other again."
            : "This will permanently delete the group for everyone. This cannot be undone.";

  const closeAddMembers = () => {
    setShowAddMembers(false);
    setSelectedToAdd([]);
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          showCloseButton={false}
          className="w-full border-l bg-surface sm:w-[400px] sm:max-w-[400px]"
        >
          <div className="flex min-h-12 shrink-0 items-center gap-1 border-b px-2 pt-[env(safe-area-inset-top)]">
            <SheetClose
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
                  aria-label="Back to conversation"
                />
              }
            >
              <ArrowLeft className="size-5" />
            </SheetClose>
            <h2 className="truncate text-[15px] font-semibold">
              {isGroup ? "Group info" : "Info"}
            </h2>
          </div>

          <SheetBody className="space-y-0 px-0 py-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {error && (
              <div className="border-b bg-destructive/10 px-4 py-2 text-xs text-destructive">
                {error}
              </div>
            )}

            {/* Profile */}
            <section className="flex flex-col items-center border-b px-6 pb-5 pt-6 text-center">
              <Avatar className="size-28">
                <AvatarImage src={avatarUrl ?? undefined} alt={chat.name} />
                <AvatarFallback className="bg-primary/20 text-2xl font-semibold text-foreground">
                  {getInitials(chat.name)}
                </AvatarFallback>
              </Avatar>

              <h3 className="mt-4 max-w-full truncate text-xl font-semibold leading-tight">
                {chat.name}
              </h3>

              <p
                className={cn(
                  "mt-1 max-w-full truncate text-sm",
                  isOnline
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-muted-foreground"
                )}
              >
                {statusText}
              </p>

              {!isGroup && chat.username && (
                <p className="mt-0.5 max-w-full truncate text-sm text-muted-foreground">
                  @{chat.username}
                </p>
              )}

              {!isGroup && bio && (
                <p className="mt-3 max-w-[320px] whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/90">
                  {bio}
                </p>
              )}

              {isGroup && chat.description && (
                <p className="mt-3 max-w-[320px] whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/90">
                  {chat.description}
                </p>
              )}
            </section>

            {/* Quick actions */}
            <div className="flex items-start justify-center gap-1 border-b px-3 py-3">
              {!isGroup && (
                <ProfileAction
                  icon={MessageCircle}
                  label="Message"
                  primary
                  onClick={() => onOpenChange(false)}
                />
              )}

              {onStartCall && (
                <ProfileAction
                  icon={Phone}
                  label="Audio"
                  disabled={effectiveCallDisabled}
                  onClick={() => onStartCall("audio")}
                />
              )}

              {onStartCall && (
                <ProfileAction
                  icon={Video}
                  label="Video"
                  disabled={effectiveCallDisabled}
                  onClick={() => onStartCall("video")}
                />
              )}

              {isGroup && isAdmin && (
                <ProfileAction
                  icon={UserPlus}
                  label="Add"
                  primary
                  onClick={() => setShowAddMembers(true)}
                />
              )}

              {isGroup && isAdmin && (
                <ProfileAction
                  icon={Pencil}
                  label="Edit"
                  onClick={() => setIsEditing(true)}
                />
              )}
            </div>

            {/* Edit group */}
            {isGroup && isEditing && (
              <section className="border-b px-4 py-4">
                <h3 className="mb-3 text-[13px] font-semibold">Edit group</h3>
                <form onSubmit={handleSaveEdit} className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">
                      Group name
                    </label>
                    <Input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      maxLength={120}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">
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

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">
                      Avatar URL
                    </label>
                    <Input
                      type="url"
                      value={editAvatarUrl}
                      onChange={(e) => setEditAvatarUrl(e.target.value)}
                      placeholder="https://example.com/avatar.png"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      variant="ghost"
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
              </section>
            )}

            {/* Details */}
            {!isGroup ? (
              <section className="border-b">
                <SectionTitle>Details</SectionTitle>
                <div className="pb-1">
                  <DetailRow
                    icon={AtSign}
                    label="Username"
                    value={chat.username ? `@${chat.username}` : "—"}
                  />
                  <DetailRow
                    icon={CalendarDays}
                    label="Conversation started"
                    value={formatDate(chat.createdAt)}
                  />
                </div>
              </section>
            ) : (
              <section className="border-b">
                <SectionTitle>Group details</SectionTitle>
                <div className="pb-1">
                  <DetailRow
                    icon={CalendarDays}
                    label="Created"
                    value={formatDate(chat.createdAt)}
                  />
                  <DetailRow
                    icon={Crown}
                    label="Admins"
                    value={
                      admins.length
                        ? admins.map((admin) => admin.name).join(", ")
                        : "—"
                    }
                  />
                </div>
              </section>
            )}

            {/* Group members */}
            {isGroup && (
              <section className="border-b">
                <SectionTitle
                  action={
                    isAdmin && !showAddMembers ? (
                      <button
                        type="button"
                        onClick={() => setShowAddMembers(true)}
                        className="cursor-pointer text-xs font-medium text-foreground hover:underline"
                      >
                        Add members
                      </button>
                    ) : undefined
                  }
                >
                  Members
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    {participants.length || chat.memberCount}
                  </span>
                </SectionTitle>

                {isAdmin && showAddMembers && (
                  <div className="border-y bg-muted/20 px-4 py-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">Add members</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="size-7 cursor-pointer rounded-full"
                        onClick={closeAddMembers}
                        aria-label="Close add members"
                      >
                        <X className="size-4" />
                      </Button>
                    </div>

                    {selectedToAdd.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {selectedToAdd.map((user) => (
                          <Badge
                            key={user.id}
                            variant="secondary"
                            className="gap-1"
                          >
                            {user.name}
                            <button
                              type="button"
                              className="cursor-pointer"
                              onClick={() =>
                                setSelectedToAdd((prev) =>
                                  prev.filter((item) => item.id !== user.id)
                                )
                              }
                              aria-label={`Remove ${user.name}`}
                            >
                              <X className="size-3" />
                            </button>
                          </Badge>
                        ))}
                      </div>
                    )}

                    <div className="mt-2">
                      <ChatSearch
                        value={userSearch}
                        onChange={setUserSearch}
                        placeholder="Search people"
                      />
                    </div>

                    <div className="mt-1 max-h-56 overflow-y-auto">
                      {loadingUsers ? (
                        <p className="py-4 text-center text-xs text-muted-foreground">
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
                              className="flex w-full cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted/60"
                            >
                              <Avatar className="size-8">
                                <AvatarImage
                                  src={user.avatarUrl ?? undefined}
                                />
                                <AvatarFallback>
                                  {getInitials(user.name)}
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
                              {isPicked && (
                                <Check className="size-4 shrink-0 text-primary" />
                              )}
                            </button>
                          );
                        })
                      ) : (
                        <p className="py-4 text-center text-xs text-muted-foreground">
                          No people found.
                        </p>
                      )}
                    </div>

                    <div className="mt-2 flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={closeAddMembers}
                        disabled={busy}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy || selectedToAdd.length === 0}
                        onClick={() => void handleAddMembers()}
                      >
                        {busy
                          ? "Adding..."
                          : `Add (${selectedToAdd.length})`}
                      </Button>
                    </div>
                  </div>
                )}

                <div className="pb-1">
                  {isLoadingMessages && participants.length === 0 ? (
                    <div className="space-y-1 px-4 py-2">
                      {[0, 1, 2].map((index) => (
                        <div
                          key={index}
                          className="flex items-center gap-3 py-1.5"
                        >
                          <Skeleton className="size-9 shrink-0 rounded-full" />
                          <div className="flex-1 space-y-1.5">
                            <Skeleton className="h-3 w-28" />
                            <Skeleton className="h-2.5 w-16" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : participants.length > 0 ? (
                    participants.map((member) => {
                      const isSelf = member.id === currentUserId;
                      return (
                        <div
                          key={member.id}
                          className="flex items-center gap-3 px-4 py-2 transition-colors hover:bg-muted/50"
                        >
                          <div className="relative shrink-0">
                            <Avatar className="size-9">
                              <AvatarImage
                                src={member.avatarUrl ?? undefined}
                                alt={member.name}
                              />
                              <AvatarFallback>
                                {getInitials(member.name)}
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

                          {isAdmin && !isSelf && (
                            <DropdownMenu>
                              <DropdownMenuTrigger
                                render={
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    className="size-7 shrink-0 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
                                    disabled={busy}
                                    aria-label={`Manage ${member.name}`}
                                  />
                                }
                              >
                                <MoreVertical className="size-4" />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent>
                                <DropdownMenuItem
                                  onClick={() =>
                                    void handleRoleChange(
                                      member.id,
                                      member.role === "admin"
                                        ? "member"
                                        : "admin"
                                    )
                                  }
                                >
                                  {member.role === "admin" ? (
                                    <ShieldOff className="size-4" />
                                  ) : (
                                    <Shield className="size-4" />
                                  )}
                                  {member.role === "admin"
                                    ? "Dismiss as admin"
                                    : "Promote to admin"}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="text-destructive data-highlighted:bg-destructive/10"
                                  onClick={() =>
                                    setConfirmAction({
                                      type: "remove",
                                      user: member,
                                    })
                                  }
                                >
                                  <UserMinus className="size-4" />
                                  Remove from group
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <p className="px-4 py-4 text-center text-xs text-muted-foreground">
                      No members to show.
                    </p>
                  )}
                </div>
              </section>
            )}

            {/* Status history (1:1 contacts) */}
            {!isGroup && chat.participant && (
              <UserStatusHistory
                userId={chat.participant.id}
                isOwnProfile={false}
                active={open}
              />
            )}

            {/* Shared media */}
            <section className="border-b">
              <SectionTitle>Shared media</SectionTitle>

              <div
                role="tablist"
                aria-label="Shared content"
                className="flex items-center gap-1 border-b px-2"
              >
                {mediaTabs.map((tab) => {
                  const isActive = mediaTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setMediaTab(tab.id)}
                      className={cn(
                        "relative flex cursor-pointer items-center gap-1.5 px-3 py-2.5 text-[13px] font-medium outline-none transition-colors focus-visible:bg-muted/60",
                        isActive
                          ? "text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {tab.label}
                      {tab.count > 0 && (
                        <span className="text-[11px] text-muted-foreground">
                          {tab.count}
                        </span>
                      )}
                      {isActive && (
                        <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div>
                {isLoadingMessages ? (
                  <div
                    className="grid grid-cols-3 gap-0.5 p-0.5"
                    aria-hidden="true"
                  >
                    {Array.from({ length: 6 }).map((_, index) => (
                      <Skeleton
                        key={index}
                        className="aspect-square rounded-sm"
                      />
                    ))}
                  </div>
                ) : mediaTab === "media" ? (
                  sharedMedia.length > 0 ? (
                    <div className="grid grid-cols-3 gap-0.5 p-0.5">
                      {sharedMedia.map((message) => (
                        <MediaThumb key={message.id} message={message} />
                      ))}
                    </div>
                  ) : (
                    <EmptyState
                      icon={ImageIcon}
                      title="No media"
                      description="Photos shared in this chat will appear here."
                    />
                  )
                ) : mediaTab === "files" ? (
                  sharedFiles.length > 0 ? (
                    <ul>
                      {sharedFiles.map((message) => {
                        const url = message.attachment?.url
                          ? resolveAttachmentUrl(message.attachment.url)
                          : isHttpUrl(message.content)
                            ? message.content
                            : null;
                        const fileName =
                          message.attachment?.fileName ||
                          getFileName(message.content);
                        const sizeLabel = message.attachment?.byteSize
                          ? ` · ${formatAttachmentSize(message.attachment.byteSize)}`
                          : "";
                        const content = (
                          <>
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                              <FileText className="size-5" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium">
                                {fileName}
                              </span>
                              <span className="mt-0.5 block text-xs text-muted-foreground">
                                {formatDate(message.createdAt)}
                                {sizeLabel}
                              </span>
                            </span>
                            {url && (
                              <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
                            )}
                          </>
                        );

                        return (
                          <li key={message.id}>
                            {url ? (
                              <a
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/50"
                              >
                                {content}
                              </a>
                            ) : (
                              <div className="flex items-center gap-3 px-4 py-2.5">
                                {content}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <EmptyState
                      icon={FileText}
                      title="No files"
                      description="Files shared in this chat will appear here."
                    />
                  )
                ) : sharedLinks.length > 0 ? (
                  <ul>
                    {sharedLinks.map((link) => (
                      <li key={link.id}>
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/50"
                        >
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                            <Link2 className="size-5" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">
                              {link.url}
                            </span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">
                              {formatDate(link.createdAt)}
                            </span>
                          </span>
                          <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    icon={Link2}
                    title="No links"
                    description="Links shared in this chat will appear here."
                  />
                )}
              </div>
            </section>

            {/* Settings */}
            <section>
              <SectionTitle>Settings</SectionTitle>
              <div className="pb-1">
                <RowButton
                  icon={chat.pinned ? PinOff : Pin}
                  label={
                    chat.pinned ? "Unpin conversation" : "Pin conversation"
                  }
                  onClick={() => void handleTogglePin()}
                  disabled={busy}
                />

                {onToggleMute && (
                  <RowButton
                    icon={chat.muted ? Bell : BellOff}
                    label={
                      chat.muted
                        ? "Unmute notifications"
                        : "Mute notifications"
                    }
                    onClick={() => void handleToggleMute()}
                    disabled={busy}
                  />
                )}

                {!isGroup && chat.participant && blockedByMe && onUnblockUser && (
                  <RowButton
                    icon={ShieldOff}
                    label={`Unblock ${chat.name}`}
                    onClick={() => setConfirmAction({ type: "unblock" })}
                    disabled={busy}
                  />
                )}

                {!isGroup && chat.participant && !isBlocked && onBlockUser && (
                  <RowButton
                    icon={Ban}
                    label={`Block ${chat.name}`}
                    onClick={() => setConfirmAction({ type: "block" })}
                    disabled={busy}
                    destructive
                  />
                )}

                {isGroup && (
                  <RowButton
                    icon={LogOut}
                    label="Leave group"
                    onClick={() => setConfirmAction({ type: "leave" })}
                    disabled={busy}
                    destructive
                  />
                )}

                {isGroup && isAdmin && (
                  <RowButton
                    icon={Trash2}
                    label="Delete group"
                    onClick={() => setConfirmAction({ type: "delete" })}
                    disabled={busy}
                    destructive
                  />
                )}
              </div>
            </section>
          </SheetBody>
        </SheetContent>
      </Sheet>

      <Dialog
        open={Boolean(confirmAction)}
        onOpenChange={(next) => {
          if (!next && !busy) setConfirmAction(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{confirmTitle}</DialogTitle>
            <DialogDescription>{confirmDescription}</DialogDescription>
          </DialogHeader>

          {error && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmAction(null)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={
                confirmAction?.type === "unblock" ? "default" : "destructive"
              }
              onClick={() => void handleConfirm()}
              disabled={busy}
            >
              {busy ? "Processing..." : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ConversationDetailsSidebar;
