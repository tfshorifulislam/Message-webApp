"use client";

import { useState } from "react";
import {
  ArrowLeft,
  History,
  Info,
  LockKeyhole,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Pin,
  PinOff,
  Users,
  Video,
  X,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import ChatMessageList from "./ChatMessageList";
import ChatMessageInput from "./ChatMessageInput";
import { ChatConversationViewProps } from "@/types/chat";

function formatCallDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return "";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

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
  onStartCall,
  onJoinGroupCall,
  activeGroupCall = null,
  isCallActive = false,
  calls = [],
  onBack,
}: ChatConversationViewProps) => {
  const [showCallHistory, setShowCallHistory] = useState(false);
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
    <section className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
      {/* Header */}
      <header className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b px-2.5 pt-[env(safe-area-inset-top)] pb-2 sm:min-h-16 sm:px-5 sm:py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          {onBack && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 shrink-0 cursor-pointer rounded-full text-muted-foreground hover:text-foreground md:hidden"
              onClick={onBack}
              aria-label="Back to chats"
              title="Back to chats"
            >
              <ArrowLeft className="size-5" />
            </Button>
          )}

          {isGroup && (
            <Avatar className="size-9 shrink-0 sm:size-10">
              <AvatarImage src={chat.avatar ?? undefined} alt={chat.name} />
              <AvatarFallback>
                {chat.name.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              {isGroup && (
                <Users className="size-4 shrink-0 text-muted-foreground" />
              )}
              <h3 className="truncate text-sm font-semibold sm:text-base">
                {chat.name}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              {chat.username && (
                <span className="max-w-[120px] truncate text-xs text-muted-foreground sm:max-w-none">
                  @{chat.username}
                </span>
              )}

              {statusText && (
                <span
                  className={`truncate text-xs ${
                    isTyping || (!isGroup && chat.online)
                      ? "font-medium text-emerald-600"
                      : "text-muted-foreground"
                  }`}
                >
                  {chat.username ? `• ${statusText}` : statusText}
                </span>
              )}

              {!isGroup && (
                <span className="hidden items-center gap-1 text-xs text-emerald-600 sm:flex">
                  <LockKeyhole className="size-3" />
                  Encrypted
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          {onStartCall && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
                onClick={() => onStartCall("audio")}
                disabled={isCallActive || Boolean(isGroup && activeGroupCall)}
                aria-label="Audio call"
                title={
                  isGroup && activeGroupCall
                    ? "Group call already active"
                    : isGroup
                      ? "Start group audio call"
                      : "Start audio call"
                }
              >
                <Phone className="size-4" />
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
                onClick={() => onStartCall("video")}
                disabled={isCallActive || Boolean(isGroup && activeGroupCall)}
                aria-label="Video call"
                title={
                  isGroup && activeGroupCall
                    ? "Group call already active"
                    : isGroup
                      ? "Start group video call"
                      : "Start video call"
                }
              >
                <Video className="size-4" />
              </Button>

              <Button
                type="button"
                variant={showCallHistory ? "secondary" : "ghost"}
                size="icon"
                className="size-9 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
                onClick={() => setShowCallHistory((prev) => !prev)}
                aria-label="Call history"
                title="Call history"
              >
                <History className="size-4" />
              </Button>
            </>
          )}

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

      {/* Active Group Call Banner */}
      {isGroup && activeGroupCall && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-emerald-500/10 px-4 py-2 text-xs sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex size-2 shrink-0 rounded-full bg-emerald-500" />
            <span className="font-medium text-emerald-700 dark:text-emerald-300">
              Ongoing group {activeGroupCall.callType} call
            </span>
            <span className="text-muted-foreground">
              • {activeGroupCall.participantCount} participant
              {activeGroupCall.participantCount === 1 ? "" : "s"}
            </span>
          </div>
          {onJoinGroupCall && (
            <Button
              type="button"
              size="sm"
              disabled={isCallActive}
              onClick={() => onJoinGroupCall(activeGroupCall.callId)}
              className="h-7 cursor-pointer rounded-full bg-emerald-600 px-3 text-xs text-white hover:bg-emerald-500"
            >
              Join Call
            </Button>
          )}
        </div>
      )}

      {/* Call History Drawer */}
      {showCallHistory && (
        <div className="max-h-56 shrink-0 overflow-y-auto border-b bg-muted/30 px-5 py-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Call History ({calls.length})
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-6 cursor-pointer"
              onClick={() => setShowCallHistory(false)}
              aria-label="Close call history"
            >
              <X className="size-3.5" />
            </Button>
          </div>

          {calls.length === 0 ? (
            <p className="py-3 text-center text-xs text-muted-foreground">
              No calls yet in this conversation.
            </p>
          ) : (
            <div className="space-y-1.5">
              {calls.map((call) => {
                const isOutgoing = call.callerId === currentUserId;
                const isMissed =
                  call.status === "missed" ||
                  call.status === "rejected" ||
                  call.status === "busy";
                const durationLabel = formatCallDuration(call.durationSeconds);

                return (
                  <div
                    key={call.id}
                    className="flex items-center justify-between rounded-lg border bg-background px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      {isMissed ? (
                        <PhoneMissed className="size-4 text-destructive" />
                      ) : isOutgoing ? (
                        <PhoneOutgoing className="size-4 text-emerald-600" />
                      ) : (
                        <PhoneIncoming className="size-4 text-sky-600" />
                      )}

                      <div>
                        <p className="font-medium capitalize">
                          {isOutgoing ? "Outgoing" : "Incoming"} {call.callType}{" "}
                          call
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {new Date(call.createdAt).toLocaleString("en-US", {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                          {durationLabel ? ` • ${durationLabel}` : ""}
                        </p>
                      </div>
                    </div>

                    <Badge
                      variant={isMissed ? "destructive" : "secondary"}
                      className="capitalize text-[10px]"
                    >
                      {call.status}
                    </Badge>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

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
