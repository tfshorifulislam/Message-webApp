"use client";

import { useState } from "react";
import {
  ArrowLeft,
  History,
  Info,
  MoreVertical,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import ChatMessageList from "./ChatMessageList";
import ChatMessageInput from "./ChatMessageInput";
import { ChatConversationViewProps } from "@/types/chat";
import { cn } from "@/lib/utils";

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
  onOpenConversationDetails,
  onStartCall,
  onJoinGroupCall,
  activeGroupCall = null,
  isCallActive = false,
  calls = [],
  onBack,
  hasOlderMessages = false,
  isLoadingOlder = false,
  onLoadOlder,
}: ChatConversationViewProps) => {
  const [showCallHistory, setShowCallHistory] = useState(false);
  const isGroup = chat.type === "group";
  const onlineCount = isGroup
    ? participants.filter((p) => p.online).length
    : 0;
  const memberCount = isGroup ? participants.length || chat.memberCount : 0;
  const avatarUrl = chat.avatar ?? chat.participant?.avatarUrl ?? null;

  let statusText = "";
  if (isTyping) {
    statusText =
      isGroup && typingUserNames.length > 0
        ? `${typingUserNames.join(", ")} typing`
        : "typing";
  } else if (isGroup) {
    statusText = `${memberCount} member${memberCount === 1 ? "" : "s"}${
      onlineCount > 0 ? ` · ${onlineCount} online` : ""
    }`;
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

  const callActionDisabled = isCallActive || Boolean(isGroup && activeGroupCall);

  return (
    <section className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-background">
      {/* Header */}
      <header className="flex min-h-16 shrink-0 items-center justify-between gap-2 border-b bg-surface/95 px-2.5 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur supports-[backdrop-filter]:bg-surface/85 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          {onBack && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 shrink-0 cursor-pointer rounded-full text-muted-foreground hover:text-foreground md:hidden"
              onClick={onBack}
              aria-label="Back to conversations"
              title="Back to conversations"
            >
              <ArrowLeft className="size-5" />
            </Button>
          )}

          <button
            type="button"
            onClick={onOpenConversationDetails}
            disabled={!onOpenConversationDetails}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-default sm:gap-3"
            aria-label="Open conversation info"
          >
            <span className="relative block shrink-0">
              <Avatar className="size-10">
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
                    chat.online ? "bg-emerald-500" : "bg-muted-foreground/40"
                  )}
                />
              )}
            </span>

            <span className="block min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold leading-tight tracking-tight">
                {chat.name}
              </span>

              <span className="mt-0.5 flex items-center gap-1.5">
                {isTyping ? (
                  <span className="flex min-w-0 items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <span className="truncate">{statusText}</span>
                    <span className="flex items-end gap-0.5" aria-hidden="true">
                      {[0, 1, 2].map((dot) => (
                        <span
                          key={dot}
                          className="typing-dot size-1 rounded-full bg-current"
                          style={{ animationDelay: `${dot * 120}ms` }}
                        />
                      ))}
                    </span>
                  </span>
                ) : (
                  <span
                    className={cn(
                      "truncate text-xs",
                      !isGroup && chat.online
                        ? "font-medium text-emerald-600 dark:text-emerald-400"
                        : "text-muted-foreground"
                    )}
                  >
                    {!isGroup && chat.online ? (
                      <span className="inline-flex items-center gap-1">
                        <span className="size-1.5 rounded-full bg-emerald-500" />
                        Online
                      </span>
                    ) : (
                      statusText || `@${chat.username}`
                    )}
                  </span>
                )}
              </span>
            </span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          {onStartCall && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9 cursor-pointer rounded-full text-muted-foreground hover:bg-primary/10 hover:text-foreground"
                onClick={() => onStartCall("audio")}
                disabled={callActionDisabled}
                aria-label={isGroup ? "Start group audio call" : "Start audio call"}
                title={
                  isGroup && activeGroupCall
                    ? "Group call already active"
                    : isGroup
                      ? "Start group audio call"
                      : "Start audio call"
                }
              >
                <Phone className="size-[18px]" />
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9 cursor-pointer rounded-full text-muted-foreground hover:bg-primary/10 hover:text-foreground"
                onClick={() => onStartCall("video")}
                disabled={callActionDisabled}
                aria-label={isGroup ? "Start group video call" : "Start video call"}
                title={
                  isGroup && activeGroupCall
                    ? "Group call already active"
                    : isGroup
                      ? "Start group video call"
                      : "Start video call"
                }
              >
                <Video className="size-[18px]" />
              </Button>
            </>
          )}

          {onOpenConversationDetails && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="hidden size-9 cursor-pointer rounded-full text-muted-foreground hover:text-foreground sm:inline-flex"
              onClick={onOpenConversationDetails}
              aria-label="Conversation details"
              title="Conversation details"
            >
              <Info className="size-[18px]" />
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="hidden size-9 cursor-pointer rounded-full text-muted-foreground hover:text-foreground sm:inline-flex"
            onClick={() => void onTogglePin(chat.id, !chat.pinned)}
            aria-label={chat.pinned ? "Unpin conversation" : "Pin conversation"}
            title={chat.pinned ? "Unpin conversation" : "Pin conversation"}
          >
            {chat.pinned ? (
              <PinOff className="size-[18px]" />
            ) : (
              <Pin className="size-[18px]" />
            )}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
                  aria-label="More actions"
                  title="More actions"
                />
              }
            >
              <MoreVertical className="size-[18px]" />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuLabel>Conversation</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => setShowCallHistory((prev) => !prev)}>
                <History className="size-4" />
                {showCallHistory ? "Hide call history" : "Call history"}
              </DropdownMenuItem>
              {onOpenConversationDetails && (
                <DropdownMenuItem onClick={onOpenConversationDetails}>
                  <Info className="size-4" />
                  Conversation details
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onClick={() => void onTogglePin(chat.id, !chat.pinned)}
              >
                {chat.pinned ? (
                  <PinOff className="size-4" />
                ) : (
                  <Pin className="size-4" />
                )}
                {chat.pinned ? "Unpin conversation" : "Pin conversation"}
              </DropdownMenuItem>
              {isGroup && onStartCall && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Calls</DropdownMenuLabel>
                  <DropdownMenuItem
                    disabled={callActionDisabled}
                    onClick={() => onStartCall("audio")}
                  >
                    <Phone className="size-4" />
                    Start group audio call
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={callActionDisabled}
                    onClick={() => onStartCall("video")}
                  >
                    <Video className="size-4" />
                    Start group video call
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Active Group Call Banner */}
      {isGroup && activeGroupCall && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-primary/30 bg-primary/10 px-4 py-2.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="relative flex size-2.5 shrink-0">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60" />
              <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500" />
            </span>
            <span className="font-semibold text-foreground">
              Ongoing group {activeGroupCall.callType} call
            </span>
            <span className="text-xs text-muted-foreground">
              · {activeGroupCall.participantCount} participant
              {activeGroupCall.participantCount === 1 ? "" : "s"}
            </span>
          </div>
          {onJoinGroupCall && (
            <Button
              type="button"
              size="sm"
              disabled={isCallActive}
              onClick={() => onJoinGroupCall(activeGroupCall.callId)}
              className="h-8 cursor-pointer gap-1.5 rounded-full px-3.5 text-xs"
            >
              <Phone className="size-3.5" />
              Join call
            </Button>
          )}
        </div>
      )}

      {/* Call History Drawer */}
      {showCallHistory && (
        <div className="max-h-60 shrink-0 overflow-y-auto border-b bg-surface px-4 py-3 sm:px-5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Call history · {calls.length}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-7 cursor-pointer rounded-full"
              onClick={() => setShowCallHistory(false)}
              aria-label="Close call history"
            >
              <X className="size-3.5" />
            </Button>
          </div>

          {calls.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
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
                    className="flex items-center justify-between rounded-xl border bg-background px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={cn(
                          "flex size-8 items-center justify-center rounded-full",
                          isMissed
                            ? "bg-destructive/10 text-destructive"
                            : isOutgoing
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              : "bg-sky-500/10 text-sky-600 dark:text-sky-400"
                        )}
                      >
                        {isMissed ? (
                          <PhoneMissed className="size-4" />
                        ) : isOutgoing ? (
                          <PhoneOutgoing className="size-4" />
                        ) : (
                          <PhoneIncoming className="size-4" />
                        )}
                      </span>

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
                          {durationLabel ? ` · ${durationLabel}` : ""}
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
        key={chat.id}
        messages={messages}
        currentUserId={currentUserId}
        isGroup={isGroup}
        participants={participants}
        isLoading={isLoadingMessages}
        onEditMessage={onEditMessage}
        onDeleteMessage={onDeleteMessage}
        onReplyMessage={onReplyMessage}
        hasOlderMessages={hasOlderMessages}
        isLoadingOlder={isLoadingOlder}
        onLoadOlder={onLoadOlder}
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
