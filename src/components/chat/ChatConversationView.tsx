"use client";

import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Ban,
  Bell,
  BellOff,
  Flag,
  History,
  Info,
  Lock,
  MoreVertical,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Pin,
  PinOff,
  Search,
  ShieldOff,
  Timer,
  Users,
  Video,
  X,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getWallpaperById } from "@/lib/wallpapers";
import ChatMessageList from "./ChatMessageList";
import ChatMessageInput from "./ChatMessageInput";
import { ChatConversationViewProps } from "@/types/chat";
import { formatCallDuration } from "@/lib/callDisplay";
import {
  getCallDisabledReasonForChat,
  getOutgoingRequestQuota,
  isIncomingMessageRequest,
  isOutgoingMessageRequest,
  isPrivateChatBlocked,
  isPrivateChatPendingRequest,
  MESSAGE_REQUEST_MAX_CHARS,
  MESSAGE_REQUEST_MAX_MESSAGES,
} from "@/lib/messageRequest";
import { CHAT_CONTENT_CONTAINER_CLASS, cn } from "@/lib/utils";

function formatLastSeen(isoString?: string | null): string {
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
  onSendVoiceMessage,
  onSendAttachment,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
  onTogglePinMessage,
  onToggleStarMessage,
  onForwardMessage,
  onOpenSharedStatus,
  onTogglePin,
  onToggleMute,
  onToggleArchive,
  onSetDisappearing,
  onAcceptRequest,
  onRejectRequest,
  onBlockUser,
  onUnblockUser,
  onReportUser,
  onTypingChange,
  draftValue = "",
  onDraftChange,
  wallpaperId = "default",
  onOpenConversationDetails,
  onOpenSecurity,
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
  const [showMessageSearch, setShowMessageSearch] = useState(false);
  const [messageSearchQuery, setMessageSearchQuery] = useState("");
  const [requestBusy, setRequestBusy] = useState<"accept" | "reject" | null>(
    null
  );
  const [blockActionConfirm, setBlockActionConfirm] = useState<
    "block" | "unblock" | null
  >(null);
  const [blockBusy, setBlockBusy] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(
    null
  );
  const [disappearingDialogOpen, setDisappearingDialogOpen] = useState(false);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [reportReason, setReportReason] = useState("Spam");
  const [reportDetails, setReportDetails] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const wallpaper = getWallpaperById(wallpaperId);
  const pinnedMessages = messages.filter((m) => m.isPinned && !m.deletedAt);
  const latestPinnedMessage = pinnedMessages[pinnedMessages.length - 1] ?? null;
  const isGroup = chat.type === "group";
  const incomingRequest = isIncomingMessageRequest(chat, currentUserId);
  const outgoingRequest = isOutgoingMessageRequest(chat, currentUserId);
  const isBlocked = isPrivateChatBlocked(chat);
  const isPendingRequest = isPrivateChatPendingRequest(chat);
  const blockedByMe = Boolean(isBlocked && chat.blockedBy === currentUserId);
  const callDisabledReason = getCallDisabledReasonForChat(chat);
  const requestQuota = outgoingRequest ? getOutgoingRequestQuota(chat) : null;
  const onlineCount = isGroup
    ? participants.filter((p) => p.online).length
    : 0;
  const memberCount = isGroup ? participants.length || chat.memberCount : 0;
  const avatarUrl = chat.avatar ?? chat.participant?.avatarUrl ?? null;

  let statusText = "";
  if (isBlocked) {
    statusText = "";
  } else if (isTyping) {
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

  const callActionDisabled =
    isCallActive ||
    Boolean(isGroup && activeGroupCall) ||
    isBlocked ||
    isPendingRequest;
  const normalizedMessageQuery = messageSearchQuery.trim().toLowerCase();
  const displayedMessages =
    showMessageSearch && normalizedMessageQuery
      ? messages.filter((m) =>
          m.content.toLowerCase().includes(normalizedMessageQuery)
        )
      : messages;

  return (
    <section
      className={cn(
        "flex h-full min-w-0 flex-1 flex-col overflow-hidden",
        wallpaper.lightClass,
        wallpaper.id !== "default" && `dark:${wallpaper.darkClass}`
      )}
    >
      {/* Floating Top Conversation Header */}
      <div
        className={cn(
          CHAT_CONTENT_CONTAINER_CLASS,
          "shrink-0 pt-[max(0.625rem,env(safe-area-inset-top))] pb-1.5"
        )}
      >
        <header className="flex h-[54px] items-center justify-between gap-2 rounded-full border border-black/[0.06] bg-white px-2.5 shadow-[0_2px_12px_rgba(0,0,0,0.06)] dark:border-white/10 dark:bg-surface sm:px-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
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
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-full text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-default"
              aria-label="Open conversation info"
            >
              <span className="relative block shrink-0">
                <Avatar className="size-9">
                  <AvatarImage src={avatarUrl ?? undefined} alt={chat.name} />
                  <AvatarFallback
                    className={cn(
                      "text-xs font-semibold",
                      isGroup
                        ? "bg-secondary/10 text-foreground dark:bg-white/10"
                        : "bg-primary/20 text-foreground"
                    )}
                  >
                    {chat.name.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                {isGroup ? (
                  <span className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full border-2 border-white bg-secondary text-secondary-foreground dark:border-surface">
                    <Users className="size-2.5" />
                  </span>
                ) : !isBlocked ? (
                  <span
                    className={cn(
                      "absolute bottom-0 right-0 size-2.5 rounded-full border-2 border-white dark:border-surface",
                      chat.online ? "bg-emerald-500" : "bg-muted-foreground/40"
                    )}
                  />
                ) : null}
              </span>

              <span className="block min-w-0 flex-1">
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="truncate text-[14px] font-semibold leading-tight tracking-tight text-foreground">
                    {chat.name}
                  </span>
                  {chat.muted && (
                    <BellOff
                      className="size-3.5 shrink-0 text-muted-foreground"
                      aria-label="Muted notifications"
                    />
                  )}
                  {chat.disappearingTtlSeconds && (
                    <Timer
                      className="size-3.5 shrink-0 text-primary"
                      aria-label="Disappearing messages enabled"
                    />
                  )}
                </span>

                <span className="mt-0.5 flex items-center gap-1.5">
                  {isTyping && !isBlocked ? (
                    <span className="flex min-w-0 items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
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
                        "truncate text-[11px] leading-tight",
                        !isGroup && !isBlocked && chat.online
                          ? "font-medium text-emerald-600 dark:text-emerald-400"
                          : "text-muted-foreground"
                      )}
                    >
                      {statusText || `@${chat.username}`}
                    </span>
                  )}
                </span>
              </span>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            {onStartCall && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9 cursor-pointer rounded-full text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                onClick={() => onStartCall("audio")}
                disabled={callActionDisabled}
                aria-label={isGroup ? "Start group audio call" : "Start audio call"}
                title={
                  callDisabledReason ??
                  (isGroup && activeGroupCall
                    ? "Group call already active"
                    : isGroup
                      ? "Start group audio call"
                      : "Start audio call")
                }
              >
                <Phone className="size-[18px]" />
              </Button>
            )}

            <Button
              type="button"
              variant={showMessageSearch ? "secondary" : "ghost"}
              size="icon"
              className="size-9 cursor-pointer rounded-full text-muted-foreground hover:bg-muted/70 hover:text-foreground"
              onClick={() => {
                setShowMessageSearch((prev) => {
                  if (prev) setMessageSearchQuery("");
                  return !prev;
                });
              }}
              aria-label="Search messages"
              title="Search messages"
            >
              <Search className="size-[18px]" />
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-9 cursor-pointer rounded-full text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                    aria-label="More actions"
                    title="More actions"
                  />
                }
              >
                <MoreVertical className="size-[18px]" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Conversation</DropdownMenuLabel>
                {onStartCall && (
                  <DropdownMenuItem
                    disabled={callActionDisabled}
                    onClick={() => onStartCall("video")}
                  >
                    <Video className="size-4" />
                    {isGroup ? "Start group video call" : "Start video call"}
                  </DropdownMenuItem>
                )}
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
                {onOpenSecurity && (
                  <DropdownMenuItem onClick={onOpenSecurity}>
                    <Lock className="size-4 text-emerald-500" />
                    Encryption & Safety Number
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
                {onToggleMute && (
                  <DropdownMenuItem
                    onClick={() => void onToggleMute(chat.id, !chat.muted)}
                  >
                    {chat.muted ? (
                      <Bell className="size-4" />
                    ) : (
                      <BellOff className="size-4" />
                    )}
                    {chat.muted ? "Unmute notifications" : "Mute notifications"}
                  </DropdownMenuItem>
                )}
                {onToggleArchive && (
                  <DropdownMenuItem
                    onClick={() => void onToggleArchive(chat.id, !chat.archived)}
                  >
                    {chat.archived ? (
                      <ArchiveRestore className="size-4" />
                    ) : (
                      <Archive className="size-4" />
                    )}
                    {chat.archived ? "Unarchive chat" : "Archive chat"}
                  </DropdownMenuItem>
                )}
                {onSetDisappearing && (
                  <DropdownMenuItem
                    onClick={() => setDisappearingDialogOpen(true)}
                  >
                    <Timer className="size-4" />
                    Disappearing messages
                  </DropdownMenuItem>
                )}
                {!isGroup && chat.participant && onReportUser && (
                  <DropdownMenuItem onClick={() => setReportDialogOpen(true)}>
                    <Flag className="size-4" />
                    Report {chat.name}
                  </DropdownMenuItem>
                )}
                {!isGroup && chat.participant && blockedByMe && onUnblockUser && (
                  <DropdownMenuItem
                    onClick={() => setBlockActionConfirm("unblock")}
                  >
                    <ShieldOff className="size-4" />
                    Unblock {chat.name}
                  </DropdownMenuItem>
                )}
                {!isGroup && chat.participant && !isBlocked && onBlockUser && (
                  <DropdownMenuItem
                    onClick={() => setBlockActionConfirm("block")}
                    className="text-destructive data-highlighted:bg-destructive/10"
                  >
                    <Ban className="size-4" />
                    Block {chat.name}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {showMessageSearch && (
          <div className="mt-2 flex items-center gap-2 rounded-full border border-black/[0.06] bg-white px-3.5 py-1.5 shadow-sm dark:border-white/10 dark:bg-surface">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              type="text"
              value={messageSearchQuery}
              onChange={(e) => setMessageSearchQuery(e.target.value)}
              placeholder="Search in conversation..."
              aria-label="Search in conversation"
              autoFocus
              className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
            />
            {messageSearchQuery && (
              <span className="text-[11px] text-muted-foreground">
                {displayedMessages.length} found
              </span>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => {
                setMessageSearchQuery("");
                setShowMessageSearch(false);
              }}
              aria-label="Close message search"
              className="size-6 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </Button>
          </div>
        )}
      </div>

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

      {latestPinnedMessage && (
        <div className={cn(CHAT_CONTENT_CONTAINER_CLASS, "shrink-0 pb-1")}>
          <div className="flex items-center gap-2 rounded-2xl border border-black/[0.06] bg-white/95 px-3 py-2 shadow-sm dark:border-white/10 dark:bg-surface/95">
            <Pin className="size-3.5 shrink-0 text-primary" />
            <button
              type="button"
              onClick={() => {
                setHighlightedMessageId(latestPinnedMessage.id);
                setTimeout(() => setHighlightedMessageId(null), 2200);
              }}
              className="min-w-0 flex-1 cursor-pointer text-left"
            >
              <p className="text-[11px] font-semibold text-primary">
                Pinned message
                {pinnedMessages.length > 1 ? ` (${pinnedMessages.length})` : ""}
              </p>
              <p className="truncate text-xs text-foreground">
                {latestPinnedMessage.messageType === "voice"
                  ? "Voice message"
                  : latestPinnedMessage.content}
              </p>
            </button>
            {onTogglePinMessage && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() =>
                  void onTogglePinMessage(latestPinnedMessage.id, false)
                }
                aria-label="Unpin message"
                className="size-6 shrink-0 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Messages */}
      <ChatMessageList
        key={chat.id}
        messages={displayedMessages}
        calls={showMessageSearch && normalizedMessageQuery ? [] : calls}
        currentUserId={currentUserId}
        isGroup={isGroup}
        participants={participants}
        isLoading={isLoadingMessages}
        onEditMessage={onEditMessage}
        onDeleteMessage={onDeleteMessage}
        onReplyMessage={onReplyMessage}
        onToggleReaction={onToggleReaction}
        onTogglePinMessage={onTogglePinMessage}
        onToggleStarMessage={onToggleStarMessage}
        onForwardMessage={onForwardMessage}
        onOpenSharedStatus={onOpenSharedStatus}
        highlightedMessageId={highlightedMessageId}
        hasOlderMessages={hasOlderMessages}
        isLoadingOlder={isLoadingOlder}
        onLoadOlder={onLoadOlder}
      />

      {/* Input / Message Request Controls */}
      {incomingRequest ? (
        <div
          className={cn(
            CHAT_CONTENT_CONTAINER_CLASS,
            "shrink-0 pt-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          )}
        >
          <div className="flex flex-col gap-3 rounded-2xl border border-black/[0.06] bg-white px-4 py-3.5 shadow-[0_2px_12px_rgba(0,0,0,0.06)] dark:border-white/10 dark:bg-surface sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">
                Message request from {chat.name}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Accept to reply and unlock full messaging, or reject to decline.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={requestBusy !== null}
                onClick={async () => {
                  if (!onRejectRequest) return;
                  setRequestBusy("reject");
                  try {
                    await onRejectRequest(chat.id);
                  } finally {
                    setRequestBusy(null);
                  }
                }}
                className="cursor-pointer rounded-full px-4 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                {requestBusy === "reject" ? "Rejecting..." : "Reject"}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={requestBusy !== null}
                onClick={async () => {
                  if (!onAcceptRequest) return;
                  setRequestBusy("accept");
                  try {
                    await onAcceptRequest(chat.id);
                  } finally {
                    setRequestBusy(null);
                  }
                }}
                className="cursor-pointer rounded-full bg-primary px-5 text-primary-foreground"
              >
                {requestBusy === "accept" ? "Accepting..." : "Accept"}
              </Button>
            </div>
          </div>
        </div>
      ) : isBlocked ? (
        <div
          className={cn(
            CHAT_CONTENT_CONTAINER_CLASS,
            "shrink-0 pt-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          )}
        >
          <div className="flex flex-col gap-2 rounded-2xl border border-black/[0.06] bg-white px-4 py-3 text-xs text-muted-foreground shadow-[0_2px_12px_rgba(0,0,0,0.06)] dark:border-white/10 dark:bg-surface sm:flex-row sm:items-center sm:justify-between">
            <span className={blockedByMe ? "text-left" : "w-full text-center"}>
              {blockedByMe
                ? `You blocked ${chat.name}. Messaging and calling are disabled.`
                : chat.blockedBy
                  ? "You cannot send messages or call this user."
                  : "This message request was declined. You can no longer send messages here."}
            </span>
            {blockedByMe && chat.participant && onUnblockUser && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={blockBusy}
                onClick={async () => {
                  if (!chat.participant) return;
                  setBlockBusy(true);
                  try {
                    await onUnblockUser(chat.participant.id);
                  } finally {
                    setBlockBusy(false);
                  }
                }}
                className="shrink-0 cursor-pointer rounded-full px-4"
              >
                {blockBusy ? "Unblocking..." : "Unblock"}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          {outgoingRequest && requestQuota && (
            <div className={cn(CHAT_CONTENT_CONTAINER_CLASS, "shrink-0 pt-1")}>
              <div className="rounded-xl border border-black/[0.06] bg-white/90 px-3.5 py-2 text-center text-xs text-muted-foreground shadow-sm dark:border-white/10 dark:bg-surface/90">
                {requestQuota.limitReached ? (
                  <span>
                    Message request limit reached · Waiting for{" "}
                    <strong className="font-semibold text-foreground">
                      {chat.name}
                    </strong>{" "}
                    to accept
                  </span>
                ) : (
                  <span>
                    Message request ·{" "}
                    <strong className="font-semibold text-foreground">
                      {requestQuota.messagesRemaining}/{MESSAGE_REQUEST_MAX_MESSAGES}
                    </strong>{" "}
                    messages left ·{" "}
                    <strong className="font-semibold text-foreground">
                      {requestQuota.charsRemaining}/{MESSAGE_REQUEST_MAX_CHARS}
                    </strong>{" "}
                    characters left
                  </span>
                )}
              </div>
            </div>
          )}

          <ChatMessageInput
            onSend={onSendMessage}
            onSendVoice={onSendVoiceMessage}
            onSendAttachment={onSendAttachment}
            onTypingChange={onTypingChange}
            draftValue={draftValue}
            onDraftChange={onDraftChange}
            replyingTo={replyingTo}
            replySenderName={replySenderName}
            onCancelReply={onCancelReply}
            disabled={Boolean(requestQuota?.limitReached)}
            disabledReason={
              requestQuota?.limitReached
                ? `Limit reached (${MESSAGE_REQUEST_MAX_MESSAGES} messages / ${MESSAGE_REQUEST_MAX_CHARS} characters max before acceptance).`
                : null
            }
            maxMessages={outgoingRequest ? MESSAGE_REQUEST_MAX_MESSAGES : null}
            usedMessages={requestQuota?.messagesUsed ?? 0}
            maxCharacters={outgoingRequest ? MESSAGE_REQUEST_MAX_CHARS : null}
            usedCharacters={requestQuota?.charsUsed ?? 0}
          />
        </>
      )}

      <Dialog
        open={Boolean(blockActionConfirm)}
        onOpenChange={(next) => {
          if (!next && !blockBusy) setBlockActionConfirm(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {blockActionConfirm === "unblock"
                ? `Unblock ${chat.name}?`
                : `Block ${chat.name}?`}
            </DialogTitle>
            <DialogDescription>
              {blockActionConfirm === "unblock"
                ? "You and this user will be able to message and call each other again."
                : "Blocked users cannot message you, call you, or see your online status or last seen."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setBlockActionConfirm(null)}
              disabled={blockBusy}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={blockActionConfirm === "unblock" ? "default" : "destructive"}
              disabled={blockBusy || !chat.participant}
              onClick={async () => {
                if (!chat.participant) return;
                setBlockBusy(true);
                try {
                  if (blockActionConfirm === "unblock") {
                    await onUnblockUser?.(chat.participant.id);
                  } else if (blockActionConfirm === "block") {
                    await onBlockUser?.(chat.participant.id);
                  }
                  setBlockActionConfirm(null);
                } finally {
                  setBlockBusy(false);
                }
              }}
            >
              {blockBusy
                ? "Processing..."
                : blockActionConfirm === "unblock"
                  ? "Unblock"
                  : "Block"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={disappearingDialogOpen}
        onOpenChange={setDisappearingDialogOpen}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Disappearing Messages</DialogTitle>
            <DialogDescription>
              New messages sent in this conversation will automatically disappear
              after the selected duration.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 py-2">
            {[
              { label: "Off", value: null },
              { label: "24 hours", value: 86_400 },
              { label: "7 days", value: 604_800 },
              { label: "90 days", value: 7_776_000 },
            ].map((opt) => {
              const active = (chat.disappearingTtlSeconds ?? null) === opt.value;
              return (
                <Button
                  key={opt.label}
                  type="button"
                  variant={active ? "default" : "outline"}
                  className="justify-between"
                  onClick={async () => {
                    await onSetDisappearing?.(chat.id, opt.value);
                    setDisappearingDialogOpen(false);
                  }}
                >
                  <span>{opt.label}</span>
                  {active && <span className="text-xs">Active</span>}
                </Button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={reportDialogOpen} onOpenChange={setReportDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Report {chat.name}</DialogTitle>
            <DialogDescription>
              Submit a report for review. You can also block this user from the
              conversation menu.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="flex flex-wrap gap-1.5">
              {["Spam", "Harassment", "Impersonation", "Inappropriate content"].map(
                (r) => (
                  <Button
                    key={r}
                    type="button"
                    size="sm"
                    variant={reportReason === r ? "default" : "outline"}
                    onClick={() => setReportReason(r)}
                  >
                    {r}
                  </Button>
                )
              )}
            </div>
            <textarea
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Additional details (optional)..."
              rows={3}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setReportDialogOpen(false)}
              disabled={reportBusy}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={reportBusy || !chat.participant}
              onClick={async () => {
                if (!chat.participant) return;
                setReportBusy(true);
                try {
                  await onReportUser?.(
                    chat.participant.id,
                    reportReason,
                    reportDetails
                  );
                  setReportDetails("");
                  setReportDialogOpen(false);
                } finally {
                  setReportBusy(false);
                }
              }}
            >
              {reportBusy ? "Submitting..." : "Submit Report"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
};

export default ChatConversationView;
