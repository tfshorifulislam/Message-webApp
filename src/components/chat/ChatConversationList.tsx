import { Pin, Users } from "lucide-react";
import { ChatConversationListProps } from "@/types/chat";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { Badge } from "../ui/badge";

function formatShortTime(isoString: string | null): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

const ChatConversationList = ({
  chats,
  onSelectChat,
  selectedChatId,
}: ChatConversationListProps) => {
  const sortedChats = [...chats].sort((a, b) => {
    const pinDiff = Number(b.pinned) - Number(a.pinned);
    if (pinDiff !== 0) return pinDiff;

    const timeA = new Date(a.lastMessageAt || a.updatedAt).getTime();
    const timeB = new Date(b.lastMessageAt || b.updatedAt).getTime();
    return timeB - timeA;
  });

  if (sortedChats.length === 0) {
    return (
      <p className="px-3 py-8 text-center text-sm text-muted-foreground">
        No conversations found.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-1 py-3">
      {sortedChats.map((chat) => (
        <button
          key={chat.id}
          onClick={() => onSelectChat(chat)}
          className={`flex w-full cursor-pointer items-center gap-3 rounded-xl p-3 text-left transition-colors ${
            selectedChatId === chat.id ? "bg-muted" : "hover:bg-muted"
          }`}
        >
          <div className="relative shrink-0">
            <Avatar className="size-12">
              <AvatarImage src={chat.avatar ?? undefined} alt={chat.name} />
              <AvatarFallback>
                {chat.name.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>

            {chat.online && (
              <span className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-background bg-green-500" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5 truncate text-sm font-semibold">
                {chat.type === "group" && (
                  <Users className="size-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="truncate">{chat.name}</span>
                {chat.pinned && (
                  <Pin className="size-3 shrink-0 text-muted-foreground" />
                )}
              </span>

              <span className="shrink-0 text-xs text-muted-foreground">
                {formatShortTime(chat.lastMessageAt)}
              </span>
            </div>

            <div className="mt-1 flex items-center justify-between gap-2">
              <p className="truncate text-xs text-muted-foreground">
                {chat.lastMessage || "No messages yet"}
              </p>

              {chat.unreadCount > 0 && (
                <Badge className="size-5 shrink-0 justify-center rounded-full p-0 text-[10px]">
                  {chat.unreadCount}
                </Badge>
              )}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
};

export default ChatConversationList;
