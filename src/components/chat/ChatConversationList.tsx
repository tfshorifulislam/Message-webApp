"use client";

import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Bell,
  BellOff,
  CheckCheck,
  Inbox,
  LogOut,
  MoreVertical,
  Pin,
  PinOff,
  SearchX,
  Trash2,
} from "lucide-react";
import { ChatConversationListProps, Chat } from "@/types/chat";
import { isOutgoingMessageRequest } from "@/lib/messageRequest";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { Skeleton } from "../ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { cn } from "@/lib/utils";

function formatListTime(isoString: string | null): string {
  if (!isoString) return "";
  const date = new Date(isoString);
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

  if (dayDiff <= 0) {
    return date.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
  }
  if (dayDiff === 1) return "Yesterday";
  if (dayDiff < 7) {
    return date.toLocaleDateString("en-US", { weekday: "short" });
  }
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function ConversationSkeleton() {
  return (
    <div className="flex items-center gap-3 rounded-xl px-2 py-1.5">
      <Skeleton className="size-12 shrink-0 rounded-full" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-3.5 w-32 rounded-full" />
          <Skeleton className="h-2.5 w-10 rounded-full" />
        </div>
        <Skeleton className="h-3 w-3/4 rounded-full" />
      </div>
    </div>
  );
}

type ConversationRowProps = {
  chat: Chat;
  currentUserId?: string;
  isActive: boolean;
  onSelectChat: (chat: Chat) => void;
  onPinToggle?: (chat: Chat) => void;
  onMuteToggle?: (chat: Chat) => void;
  onArchiveToggle?: (chat: Chat) => void;
  onMarkRead?: (chat: Chat) => void;
  onLeaveGroup?: (chat: Chat) => void;
  onDeleteGroup?: (chat: Chat) => void;
  onDeleteConversation?: (chat: Chat) => void;
  draftText?: string;
};

function ConversationRow({
  chat,
  currentUserId,
  isActive,
  onSelectChat,
  onPinToggle,
  onMuteToggle,
  onArchiveToggle,
  onMarkRead,
  onLeaveGroup,
  onDeleteGroup,
  onDeleteConversation,
  draftText,
}: ConversationRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const isGroup = chat.type === "group";
  const isBlocked =
    !isGroup &&
    (chat.relationshipStatus === "blocked" || chat.requestStatus === "rejected");
  const avatarUrl = chat.avatar ?? chat.participant?.avatarUrl ?? null;
  const isOnline = !isGroup && !isBlocked && chat.online;
  const hasUnread = chat.unreadCount > 0;
  const canDelete = isGroup && chat.currentUserRole === "admin";
  const isOutgoingRequest = Boolean(
    currentUserId && isOutgoingMessageRequest(chat, currentUserId)
  );

  const runAction = (action?: (chat: Chat) => void) => {
    setMenuOpen(false);
    action?.(chat);
  };

  return (
    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <div
        className="group relative"
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuOpen(true);
        }}
      >
        <button
          type="button"
          onClick={() => onSelectChat(chat)}
          aria-current={isActive ? "true" : undefined}
          className={cn(
            "relative flex w-full cursor-pointer items-center gap-3 rounded-xl py-1.5 pl-2 pr-9 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/60",
            isActive
              ? "bg-primary/12 dark:bg-sidebar-accent"
              : "hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
          )}
        >
          <div className="relative shrink-0">
            <Avatar className="size-12">
              <AvatarImage src={avatarUrl ?? undefined} alt={chat.name} />
              <AvatarFallback
                className={cn(
                  "text-sm font-semibold",
                  isGroup
                    ? "bg-secondary/10 text-foreground dark:bg-white/10"
                    : "bg-primary/20 text-foreground"
                )}
              >
                {chat.name.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>

            {isOnline && (
              <span
                className={cn(
                  "absolute bottom-0.5 right-0.5 size-3 rounded-full border-2 bg-emerald-500",
                  isActive ? "border-sidebar-accent" : "border-sidebar"
                )}
                aria-label="Online"
              />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="min-w-0 truncate text-[15px] font-semibold text-foreground">
                {chat.name}
              </span>
              {isOutgoingRequest && !isBlocked && (
                <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                  Request
                </span>
              )}
              {isBlocked && (
                <span className="shrink-0 rounded-full bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                  Blocked
                </span>
              )}
              {chat.muted && (
                <BellOff
                  className="size-3 shrink-0 text-muted-foreground"
                  aria-label="Muted"
                />
              )}
              {chat.pinned && (
                <Pin
                  className="size-3 shrink-0 rotate-45 text-muted-foreground"
                  aria-label="Pinned"
                />
              )}
              <span
                className={cn(
                  "ml-auto shrink-0 text-[11px] tabular-nums",
                  hasUnread
                    ? "font-semibold text-foreground"
                    : "text-muted-foreground"
                )}
              >
                {formatListTime(chat.lastMessageAt)}
              </span>
            </div>

            <div className="mt-0.5 flex items-center gap-2">
              {draftText?.trim() ? (
                <p className="min-w-0 flex-1 truncate text-[13px] leading-5">
                  <span className="font-semibold text-rose-600 dark:text-rose-400">
                    Draft:{" "}
                  </span>
                  <span className="text-muted-foreground">{draftText.trim()}</span>
                </p>
              ) : (
                <p
                  className={cn(
                    "min-w-0 flex-1 truncate text-[13px] leading-5",
                    hasUnread
                      ? "font-medium text-foreground"
                      : "text-muted-foreground"
                  )}
                >
                  {chat.lastMessage || "No messages yet"}
                </p>
              )}

              {hasUnread && (
                <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
                  {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
                </span>
              )}
            </div>
          </div>
        </button>

        <DropdownMenuTrigger
          aria-label={`Actions for ${chat.name}`}
          className={cn(
            "absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-none transition-all hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/60",
            menuOpen
              ? "opacity-100"
              : "opacity-100 md:opacity-0 md:group-hover:opacity-100"
          )}
        >
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" side="bottom" className="min-w-44">
          <DropdownMenuItem onClick={() => runAction(onPinToggle)}>
            {chat.pinned ? (
              <PinOff className="size-4" />
            ) : (
              <Pin className="size-4" />
            )}
            {chat.pinned ? "Unpin" : "Pin to top"}
          </DropdownMenuItem>

          <DropdownMenuItem onClick={() => runAction(onMuteToggle)}>
            {chat.muted ? (
              <Bell className="size-4" />
            ) : (
              <BellOff className="size-4" />
            )}
            {chat.muted ? "Unmute notifications" : "Mute notifications"}
          </DropdownMenuItem>

          {onArchiveToggle && (
            <DropdownMenuItem onClick={() => runAction(onArchiveToggle)}>
              {chat.archived ? (
                <ArchiveRestore className="size-4" />
              ) : (
                <Archive className="size-4" />
              )}
              {chat.archived ? "Unarchive chat" : "Archive chat"}
            </DropdownMenuItem>
          )}

          <DropdownMenuItem
            onClick={() => runAction(onDeleteConversation)}
            className="text-destructive data-highlighted:bg-destructive/10"
          >
            <Trash2 className="size-4" />
            Delete Conversation
          </DropdownMenuItem>

          {hasUnread && (
            <DropdownMenuItem onClick={() => runAction(onMarkRead)}>
              <CheckCheck className="size-4" />
              Mark as read
            </DropdownMenuItem>
          )}

          {isGroup && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => runAction(onLeaveGroup)}>
                <LogOut className="size-4" />
                Leave group
              </DropdownMenuItem>
              {canDelete && (
                <DropdownMenuItem
                  onClick={() => runAction(onDeleteGroup)}
                  className="text-destructive data-highlighted:bg-destructive/10"
                >
                  <Trash2 className="size-4" />
                  Delete group
                </DropdownMenuItem>
              )}
            </>
          )}
        </DropdownMenuContent>
      </div>
    </DropdownMenu>
  );
}

const ChatConversationList = ({
  chats,
  onSelectChat,
  selectedChatId,
  isLoading = false,
  hasSearch = false,
  emptyTitle,
  emptyDescription,
  onPinToggle,
  onMuteToggle,
  onArchiveToggle,
  onMarkRead,
  onLeaveGroup,
  onDeleteGroup,
  onDeleteConversation,
  draftsByConversation,
  currentUserId,
}: ChatConversationListProps) => {
  const sortedChats = [...chats].sort((a, b) => {
    const pinDiff = Number(b.pinned) - Number(a.pinned);
    if (pinDiff !== 0) return pinDiff;

    const timeA = new Date(a.lastMessageAt || a.updatedAt).getTime();
    const timeB = new Date(b.lastMessageAt || b.updatedAt).getTime();
    return timeB - timeA;
  });

  if (isLoading) {
    return (
      <div className="space-y-0.5 py-2" aria-hidden="true">
        {Array.from({ length: 7 }).map((_, index) => (
          <ConversationSkeleton key={index} />
        ))}
      </div>
    );
  }

  if (sortedChats.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted/60">
          {hasSearch ? (
            <SearchX className="size-5 text-muted-foreground" />
          ) : (
            <Inbox className="size-5 text-muted-foreground" />
          )}
        </div>
        <p className="mt-4 text-sm font-semibold">
          {emptyTitle ?? (hasSearch ? "No matches found" : "No conversations yet")}
        </p>
        <p className="mt-1 max-w-[220px] text-xs leading-relaxed text-muted-foreground">
          {emptyDescription ??
            (hasSearch
              ? "Try a different name or username."
              : "Start a new chat or create a group to get going.")}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-0.5 py-1">
      {sortedChats.map((chat) => (
        <ConversationRow
          key={chat.id}
          chat={chat}
          currentUserId={currentUserId}
          isActive={selectedChatId === chat.id}
          onSelectChat={onSelectChat}
          onPinToggle={onPinToggle}
          onMuteToggle={onMuteToggle}
          onArchiveToggle={onArchiveToggle}
          onMarkRead={onMarkRead}
          onLeaveGroup={onLeaveGroup}
          onDeleteGroup={onDeleteGroup}
          onDeleteConversation={onDeleteConversation}
          draftText={draftsByConversation?.[chat.id]}
        />
      ))}
    </div>
  );
};

export default ChatConversationList;
