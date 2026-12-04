import { Info, LockKeyhole, Pin, PinOff, Users } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import ChatMessageList from "./ChatMessageList";
import ChatMessageInput from "./ChatMessageInput";
import { ChatConversationViewProps } from "@/types/chat";

function formatLastSeen(isoString?: string): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return `Last seen ${date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

const ChatConversationView = ({
  chat,
  currentUserId,
  messages,
  participants = [],
  isLoadingMessages = false,
  isTyping = false,
  typingUserNames = [],
  replyingTo = null,
  onReplyMessage,
  onCancelReply,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onTogglePin,
  onTypingChange,
  onOpenGroupDetails,
}: ChatConversationViewProps) => {
  const isGroup = chat.type === "group";
  const onlineCount = isGroup
    ? participants.filter((p) => p.online).length
    : 0;
  const memberCount = isGroup
    ? participants.length || chat.memberCount
    : 0;

  let statusText = "";
  if (isTyping) {
    statusText =
      isGroup && typingUserNames.length > 0
        ? `${typingUserNames.join(", ")} typing...`
        : "typing...";
  } else if (isGroup) {
    statusText = `${memberCount} members${onlineCount > 0 ? `, ${onlineCount} online` : ""}`;
  } else {
    statusText = chat.online
      ? "Online"
      : formatLastSeen(chat.participant?.lastSeen);
  }

  const replySenderName = replyingTo
    ? replyingTo.senderId === currentUserId
      ? "You"
      : isGroup
        ? participants.find((p) => p.id === replyingTo.senderId)?.name ||
          "Member"
        : chat.name
    : null;

  return (
    <section className="flex h-full min-w-0 flex-1 flex-col">
      {/* Header */}
      <header className="flex h-16 shrink-0 items-center justify-between border-b px-5">
        <div className="flex min-w-0 items-center gap-3">
          {isGroup && (
            <Avatar className="size-10 shrink-0">
              <AvatarImage src={chat.avatar ?? undefined} alt={chat.name} />
              <AvatarFallback>
                {chat.name.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {isGroup && (
                <Users className="size-4 shrink-0 text-muted-foreground" />
              )}
              <h3 className="truncate font-semibold">{chat.name}</h3>
            </div>

            <div className="flex items-center gap-1.5">
              {chat.username && (
                <span className="text-xs text-muted-foreground">
                  @{chat.username}
                </span>
              )}

              {statusText && (
                <span
                  className={`text-xs ${
                    isTyping || (!isGroup && chat.online)
                      ? "font-medium text-emerald-600"
                      : "text-muted-foreground"
                  }`}
                >
                  {chat.username ? `• ${statusText}` : statusText}
                </span>
              )}

              {!isGroup && (
                <span className="flex items-center gap-1 text-xs text-emerald-600">
                  <LockKeyhole className="size-3" />
                  Encrypted
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isGroup && onOpenGroupDetails && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
              onClick={onOpenGroupDetails}
              aria-label="Group details"
              title="Group details"
            >
              <Info className="size-4" />
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
            onClick={() => void onTogglePin(chat.id, !chat.pinned)}
            aria-label={chat.pinned ? "Unpin conversation" : "Pin conversation"}
            title={chat.pinned ? "Unpin conversation" : "Pin conversation"}
          >
            {chat.pinned ? (
              <PinOff className="size-4" />
            ) : (
              <Pin className="size-4" />
            )}
          </Button>
        </div>
      </header>

      {/* Messages */}
      <ChatMessageList
        messages={messages}
        currentUserId={currentUserId}
        isGroup={isGroup}
        participants={participants}
        isLoading={isLoadingMessages}
        onEditMessage={onEditMessage}
        onDeleteMessage={onDeleteMessage}
        onReplyMessage={onReplyMessage}
      />

      {/* Input */}
      <ChatMessageInput
        onSend={onSendMessage}
        onTypingChange={onTypingChange}
        replyingTo={replyingTo}
        replySenderName={replySenderName}
        onCancelReply={onCancelReply}
      />
    </section>
  );
};

export default ChatConversationView;
