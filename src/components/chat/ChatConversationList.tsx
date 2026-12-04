import { Inbox, Pin, SearchX, Users } from "lucide-react";
import { ChatConversationListProps } from "@/types/chat";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { Badge } from "../ui/badge";
import { Skeleton } from "../ui/skeleton";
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
    <div className="flex items-center gap-3 rounded-xl px-3 py-3">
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

const ChatConversationList = ({
  chats,
  onSelectChat,
  selectedChatId,
  isLoading = false,
  hasSearch = false,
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
        <div className="flex size-14 items-center justify-center rounded-2xl bg-muted">
          {hasSearch ? (
            <SearchX className="size-6 text-muted-foreground" />
          ) : (
            <Inbox className="size-6 text-muted-foreground" />
          )}
        </div>
        <p className="mt-4 text-sm font-semibold">
          {hasSearch ? "No matches found" : "No conversations yet"}
        </p>
        <p className="mt-1 max-w-[220px] text-xs leading-relaxed text-muted-foreground">
          {hasSearch
            ? "Try a different name or username."
            : "Start a new chat or create a group to get going."}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-0.5 py-1">
      {sortedChats.map((chat) => {
        const isActive = selectedChatId === chat.id;
        const isGroup = chat.type === "group";
        const avatarUrl = chat.avatar ?? chat.participant?.avatarUrl ?? null;
        const isOnline = !isGroup && chat.online;

        return (
          <button
            key={chat.id}
            onClick={() => onSelectChat(chat)}
            aria-current={isActive ? "true" : undefined}
            className={cn(
              "group relative flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
              isActive
                ? "bg-primary/10 dark:bg-primary/15"
                : "hover:bg-muted/70"
            )}
          >
            <span
              className={cn(
                "absolute left-0 top-2 bottom-2 w-1 rounded-full bg-primary transition-opacity",
                isActive ? "opacity-100" : "opacity-0"
              )}
              aria-hidden="true"
            />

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

              {isGroup ? (
                <span className="absolute -bottom-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full border-2 border-surface bg-secondary text-secondary-foreground">
                  <Users className="size-2.5" />
                </span>
              ) : (
                <span
                  className={cn(
                    "absolute bottom-0 right-0 size-3 rounded-full border-2 border-surface",
                    isOnline ? "bg-emerald-500" : "bg-muted-foreground/40"
                  )}
                  aria-label={isOnline ? "Online" : "Offline"}
                />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-sm font-semibold text-foreground">
                    {chat.name}
                  </span>
                  {chat.pinned && (
                    <Pin className="size-3 shrink-0 rotate-45 text-muted-foreground" />
                  )}
                </span>

                <span
                  className={cn(
                    "shrink-0 text-[11px] tabular-nums",
                    chat.unreadCount > 0
                      ? "font-semibold text-foreground"
                      : "text-muted-foreground"
                  )}
                >
                  {formatListTime(chat.lastMessageAt)}
                </span>
              </div>

              <div className="mt-0.5 flex items-center justify-between gap-2">
                <p
                  className={cn(
                    "truncate text-xs",
                    chat.unreadCount > 0
                      ? "font-medium text-foreground"
                      : "text-muted-foreground"
                  )}
                >
                  {chat.lastMessage || "No messages yet"}
                </p>

                {chat.unreadCount > 0 && (
                  <Badge className="h-5 min-w-5 shrink-0 justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
                    {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
                  </Badge>
                )}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};

export default ChatConversationList;
