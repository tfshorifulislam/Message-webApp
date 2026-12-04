import { LockKeyhole, Pin, PinOff } from "lucide-react";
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
  isLoadingMessages = false,
  isTyping = false,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onTogglePin,
  onTypingChange,
}: ChatConversationViewProps) => {
  const statusText = isTyping
    ? "typing..."
    : chat.online
      ? "Online"
      : formatLastSeen(chat.participant?.lastSeen);

  return (
    <section className="flex h-full min-w-0 flex-1 flex-col">
      {/* Header */}
      <header className="flex h-16 shrink-0 items-center justify-between border-b px-5">
        <div>
          <h3 className="font-semibold">{chat.name}</h3>

          <div className="flex items-center gap-1.5">
            {chat.username && (
              <span className="text-xs text-muted-foreground">
                @{chat.username}
              </span>
            )}

            {statusText && (
              <span
                className={`text-xs ${
                  isTyping || chat.online
                    ? "font-medium text-emerald-600"
                    : "text-muted-foreground"
                }`}
              >
                • {statusText}
              </span>
            )}

            <span className="flex items-center gap-1 text-xs text-emerald-600">
              <LockKeyhole className="size-3" />
              Encrypted
            </span>
          </div>
        </div>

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
      </header>

      {/* Messages */}
      <ChatMessageList
        messages={messages}
        currentUserId={currentUserId}
        isLoading={isLoadingMessages}
        onEditMessage={onEditMessage}
        onDeleteMessage={onDeleteMessage}
      />

      {/* Input */}
      <ChatMessageInput
        onSend={onSendMessage}
        onTypingChange={onTypingChange}
      />
    </section>
  );
};

export default ChatConversationView;
