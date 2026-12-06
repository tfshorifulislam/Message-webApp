"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  CircleDot,
  Contact,
  Copy,
  LogOut,
  Lock,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Settings,
  SquarePen,
  Star,
  Sun,
  UserRound,
  Users,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme } from "@/components/providers/ThemeProvider";
import { useNotificationSoundSettings } from "@/hooks/useNotificationSoundSettings";
import { isIncomingMessageRequest } from "@/lib/messageRequest";
import ChatConversationList from "./ChatConversationList";
import { ChatSearch } from "./ChatSearch";
import { ThemeToggle } from "./ThemeToggle";
import UserStatusHistory from "@/components/status/UserStatusHistory";
import type { Chat, RightPannelProps } from "@/types/chat";
import { cn } from "@/lib/utils";

type PendingGroupAction = {
  type: "leave" | "delete";
  chat: Chat;
} | null;

const ChatRightPannel = ({
  currentUser,
  onNewChat,
  onNewGroup,
  onSelectChat,
  selectedChatId,
  chats,
  searchQuery,
  onSearchChange,
  onUpdateProfile,
  onLogout,
  isLoadingChats = false,
  onTogglePin,
  onToggleMute,
  onToggleArchive,
  onMarkRead,
  onLeaveGroup,
  onDeleteGroup,
  onDeleteConversation,
  onOpenStarredMessages,
  onOpenSettings,
  onOpenSecurity,
  onOpenStatus,
  isStatusActive = false,
  draftsByConversation,
  onError,
}: RightPannelProps) => {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { muted: soundsMuted, toggleMuted: toggleSoundsMuted } =
    useNotificationSoundSettings();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [profileOpen, setProfileOpen] = useState(false);
  const [name, setName] = useState(currentUser.name);
  const [username, setUsername] = useState(currentUser.username);
  const [bio, setBio] = useState(currentUser.bio);
  const [saving, setSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [pendingGroupAction, setPendingGroupAction] =
    useState<PendingGroupAction>(null);
  const [pendingConversationDelete, setPendingConversationDelete] =
    useState<Chat | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [copiedProfileLink, setCopiedProfileLink] = useState(false);
  const [activeTab, setActiveTab] = useState<
    "all" | "unread" | "groups" | "requests" | "archived"
  >("all");

  const incomingRequests = useMemo(
    () =>
      chats.filter((chat) => isIncomingMessageRequest(chat, currentUser.id)),
    [chats, currentUser.id]
  );

  const archivedChats = useMemo(
    () =>
      chats.filter(
        (chat) =>
          Boolean(chat.archived) &&
          !isIncomingMessageRequest(chat, currentUser.id)
      ),
    [chats, currentUser.id]
  );

  const regularChats = useMemo(
    () =>
      chats.filter(
        (chat) =>
          !chat.archived && !isIncomingMessageRequest(chat, currentUser.id)
      ),
    [chats, currentUser.id]
  );

  const unreadChats = useMemo(
    () => regularChats.filter((chat) => chat.unreadCount > 0),
    [regularChats]
  );

  const sortedUnreadChats = useMemo(() => {
    return [...unreadChats].sort((a, b) => {
      const timeA = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const timeB = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      return (Number.isNaN(timeB) ? 0 : timeB) - (Number.isNaN(timeA) ? 0 : timeA);
    });
  }, [unreadChats]);

  const groupChats = useMemo(
    () => regularChats.filter((chat) => chat.type === "group"),
    [regularChats]
  );

  const effectiveTab =
    activeTab === "requests" && incomingRequests.length === 0
      ? "all"
      : activeTab === "archived" && archivedChats.length === 0
        ? "all"
        : activeTab;

  const visibleChats = useMemo(() => {
    switch (effectiveTab) {
      case "unread":
        return unreadChats;
      case "groups":
        return groupChats;
      case "requests":
        return incomingRequests;
      case "archived":
        return archivedChats;
      default:
        return regularChats;
    }
  }, [
    archivedChats,
    effectiveTab,
    groupChats,
    incomingRequests,
    regularChats,
    unreadChats,
  ]);

  const emptyState = useMemo(() => {
    if (searchQuery.trim()) {
      return {
        title: "No matches found",
        description: "Try a different name or username.",
      };
    }
    if (effectiveTab === "requests") {
      return {
        title: "No message requests",
        description: "New message requests from people will appear here.",
      };
    }
    if (effectiveTab === "unread") {
      return {
        title: "All caught up",
        description: "No unread conversations right now.",
      };
    }
    if (effectiveTab === "groups") {
      return {
        title: "No groups yet",
        description: "Create a group to chat with multiple people.",
      };
    }
    if (effectiveTab === "archived") {
      return {
        title: "No archived chats",
        description: "Archived conversations will appear here.",
      };
    }
    return undefined;
  }, [effectiveTab, searchQuery]);

  const openProfile = () => {
    setName(currentUser.name);
    setUsername(currentUser.username);
    setBio(currentUser.bio);
    setProfileError(null);
    setProfileOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setProfileError(null);
    try {
      await onUpdateProfile({
        name: name.trim(),
        username: username.trim(),
        bio: bio.trim(),
      });
      setProfileOpen(false);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : "Failed to update profile"
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePinToggle = async (chat: Chat) => {
    try {
      await onTogglePin(chat.id, !chat.pinned);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to update pin");
    }
  };

  const handleMuteToggle = async (chat: Chat) => {
    try {
      await onToggleMute(chat.id, !chat.muted);
    } catch (err) {
      onError(
        err instanceof Error ? err.message : "Failed to update mute preference"
      );
    }
  };

  const handleMarkRead = async (chat: Chat) => {
    try {
      await onMarkRead(chat.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to mark as read");
    }
  };

  const requestGroupAction = (type: "leave" | "delete", chat: Chat) => {
    setConfirmError(null);
    setPendingGroupAction({ type, chat });
  };

  const requestConversationDelete = (chat: Chat) => {
    setConfirmError(null);
    setPendingConversationDelete(chat);
  };

  const handleConfirmConversationDelete = async () => {
    if (!pendingConversationDelete) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      await onDeleteConversation(pendingConversationDelete.id);
      setPendingConversationDelete(null);
    } catch (err) {
      setConfirmError(
        err instanceof Error ? err.message : "Something went wrong"
      );
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleConfirmGroupAction = async () => {
    if (!pendingGroupAction) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      if (pendingGroupAction.type === "leave") {
        await onLeaveGroup(pendingGroupAction.chat.id);
      } else {
        await onDeleteGroup(pendingGroupAction.chat.id);
      }
      setPendingGroupAction(null);
    } catch (err) {
      setConfirmError(
        err instanceof Error ? err.message : "Something went wrong"
      );
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <>
      <aside className="relative flex h-full w-full min-w-0 flex-row overflow-hidden rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.08)] ring-1 ring-black/[0.08] dark:shadow-none dark:ring-white/10 md:w-[350px] lg:w-[372px]">
        {/* Discord-style Far-Left Icon Rail */}
        <nav
          aria-label="Primary workspace navigation"
          className="flex w-[64px] shrink-0 flex-col items-center gap-2 bg-[#e3e5e8] py-3 dark:bg-[#1e1f22]"
        >
          {/* Chats / Home */}
          <div className="relative flex w-full items-center justify-center">
            <span
              aria-hidden="true"
              className={cn(
                "absolute left-0 w-1 rounded-r-full bg-[#060607] transition-all duration-150 dark:bg-white",
                !isStatusActive ? "h-9 opacity-100" : "h-0 opacity-0"
              )}
            />
            <button
              type="button"
              onClick={() => {
                setActiveTab("all");
                searchInputRef.current?.focus();
              }}
              aria-label="Chats"
              title="Chats"
              className={cn(
                "relative flex size-11 cursor-pointer items-center justify-center transition-all duration-150",
                !isStatusActive
                  ? "rounded-[14px] bg-primary text-primary-foreground shadow-xs"
                  : "rounded-[22px] bg-white text-[#313338] hover:rounded-[14px] hover:bg-primary hover:text-primary-foreground dark:bg-[#313338] dark:text-[#dbdee1] dark:hover:bg-primary dark:hover:text-primary-foreground"
              )}
            >
              <MessageSquare className="size-5" />
              {unreadChats.length > 0 && (
                <span className="absolute -bottom-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white ring-2 ring-[#e3e5e8] dark:ring-[#1e1f22]">
                  {unreadChats.length > 99 ? "99+" : unreadChats.length}
                </span>
              )}
            </button>
          </div>

          <div className="my-0.5 h-[2px] w-8 rounded-full bg-black/[0.08] dark:bg-white/[0.08]" />

          {/* Status */}
          <div className="relative flex w-full items-center justify-center">
            <span
              aria-hidden="true"
              className={cn(
                "absolute left-0 w-1 rounded-r-full bg-[#060607] transition-all duration-150 dark:bg-white",
                isStatusActive ? "h-9 opacity-100" : "h-0 opacity-0"
              )}
            />
            {onOpenStatus ? (
              <button
                type="button"
                onClick={onOpenStatus}
                aria-label="Status"
                aria-pressed={isStatusActive}
                title="Status"
                className={cn(
                  "flex size-11 cursor-pointer items-center justify-center transition-all duration-150",
                  isStatusActive
                    ? "rounded-[14px] bg-primary text-primary-foreground shadow-xs"
                    : "rounded-[22px] bg-white text-[#313338] hover:rounded-[14px] hover:bg-primary hover:text-primary-foreground dark:bg-[#313338] dark:text-[#dbdee1] dark:hover:bg-primary dark:hover:text-primary-foreground"
                )}
              >
                <CircleDot className="size-5" />
              </button>
            ) : (
              <Link
                href="/status"
                aria-label="Status"
                title="Status"
                className="flex size-11 items-center justify-center rounded-[22px] bg-white text-[#313338] transition-all duration-150 hover:rounded-[14px] hover:bg-primary hover:text-primary-foreground dark:bg-[#313338] dark:text-[#dbdee1] dark:hover:bg-primary dark:hover:text-primary-foreground"
              >
                <CircleDot className="size-5" />
              </Link>
            )}
          </div>

          {/* Discord-style Unread Conversation Avatars */}
          {sortedUnreadChats.length > 0 && (
            <div
              aria-label="Unread conversations"
              className="no-scrollbar flex max-h-44 w-full shrink-0 flex-col items-center gap-2 overflow-y-auto py-0.5"
            >
              {sortedUnreadChats.map((chat) => {
                const avatarSrc =
                  chat.avatar ?? chat.participant?.avatarUrl ?? undefined;
                const isSelected = selectedChatId === chat.id;
                return (
                  <div
                    key={chat.id}
                    className="relative flex w-full shrink-0 items-center justify-center"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute left-0 w-1 rounded-r-full bg-[#060607] transition-all duration-150 dark:bg-white",
                        isSelected ? "h-8" : "h-2.5"
                      )}
                    />
                    <button
                      type="button"
                      onClick={() => onSelectChat(chat)}
                      aria-label={`Open unread chat with ${chat.name} (${chat.unreadCount})`}
                      title={`${chat.name} (${chat.unreadCount} unread)`}
                      className={cn(
                        "group relative flex size-10 cursor-pointer items-center justify-center overflow-visible transition-all duration-150",
                        isSelected
                          ? "rounded-[14px] ring-2 ring-primary"
                          : "rounded-full hover:rounded-[14px]"
                      )}
                    >
                      <Avatar
                        className={cn(
                          "size-10 transition-all duration-150",
                          isSelected
                            ? "rounded-[14px]"
                            : "rounded-full group-hover:rounded-[14px]"
                        )}
                      >
                        <AvatarImage src={avatarSrc} alt={chat.name} />
                        <AvatarFallback className="bg-primary/20 text-xs font-semibold text-foreground">
                          {chat.name.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="absolute -bottom-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold leading-none text-white ring-2 ring-[#e3e5e8] dark:ring-[#1e1f22]">
                        {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Contacts */}
          <button
            type="button"
            onClick={onNewChat}
            aria-label="Contacts"
            title="Contacts"
            className="flex size-11 cursor-pointer items-center justify-center rounded-[22px] bg-white text-[#313338] transition-all duration-150 hover:rounded-[14px] hover:bg-primary hover:text-primary-foreground dark:bg-[#313338] dark:text-[#dbdee1] dark:hover:bg-primary dark:hover:text-primary-foreground"
          >
            <Contact className="size-5" />
          </button>

          {/* New Group */}
          <button
            type="button"
            onClick={onNewGroup}
            aria-label="New group"
            title="New group"
            className="flex size-11 cursor-pointer items-center justify-center rounded-[22px] bg-white text-[#313338] transition-all duration-150 hover:rounded-[14px] hover:bg-primary hover:text-primary-foreground dark:bg-[#313338] dark:text-[#dbdee1] dark:hover:bg-primary dark:hover:text-primary-foreground"
          >
            <Users className="size-5" />
          </button>

          {onOpenStarredMessages && (
            <button
              type="button"
              onClick={onOpenStarredMessages}
              aria-label="Starred messages"
              title="Starred messages"
              className="flex size-11 cursor-pointer items-center justify-center rounded-[22px] bg-white text-[#313338] transition-all duration-150 hover:rounded-[14px] hover:bg-primary hover:text-primary-foreground dark:bg-[#313338] dark:text-[#dbdee1] dark:hover:bg-primary dark:hover:text-primary-foreground"
            >
              <Star className="size-5" />
            </button>
          )}

          <div className="flex-1" />

          {/* Overflow Account Menu */}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-10 cursor-pointer rounded-full text-[#4e5058] hover:bg-black/[0.06] hover:text-[#060607] dark:text-[#949ba4] dark:hover:bg-[#35373c] dark:hover:text-white"
                  aria-label="Open menu"
                  title="Menu"
                />
              }
            >
              <Menu className="size-5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="right" sideOffset={8} className="w-60">
              <DropdownMenuLabel className="p-0 text-sm font-normal normal-case tracking-normal text-foreground">
                <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
                  <Avatar className="size-9">
                    <AvatarImage
                      src={currentUser.avatarUrl ?? undefined}
                      alt={currentUser.name}
                    />
                    <AvatarFallback className="bg-primary/20 text-foreground">
                      {currentUser.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {currentUser.name}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      @{currentUser.username}
                    </p>
                  </div>
                </div>
              </DropdownMenuLabel>

              <DropdownMenuSeparator />

              <DropdownMenuItem onClick={openProfile}>
                <UserRound className="size-4" />
                My profile
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onNewGroup}>
                <Users className="size-4" />
                New group
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onNewChat}>
                <Contact className="size-4" />
                Contacts
              </DropdownMenuItem>
              {onOpenStatus ? (
                <DropdownMenuItem onClick={onOpenStatus}>
                  <CircleDot className="size-4 text-primary" />
                  Status
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem>
                  <Link href="/status" className="flex w-full items-center gap-2">
                    <CircleDot className="size-4 text-primary" />
                    Status
                  </Link>
                </DropdownMenuItem>
              )}
              {onOpenStarredMessages && (
                <DropdownMenuItem onClick={onOpenStarredMessages}>
                  <Star className="size-4" />
                  Starred messages
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onClick={onOpenSettings ? onOpenSettings : openProfile}
              >
                <Settings className="size-4" />
                Privacy & Settings
              </DropdownMenuItem>
              {onOpenSecurity && (
                <DropdownMenuItem onClick={onOpenSecurity}>
                  <Lock className="size-4 text-emerald-500" />
                  Encryption & Devices
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={toggleTheme}>
                {resolvedTheme === "dark" ? (
                  <Sun className="size-4" />
                ) : (
                  <Moon className="size-4" />
                )}
                {resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={toggleSoundsMuted}>
                {soundsMuted ? (
                  <BellOff className="size-4" />
                ) : (
                  <Bell className="size-4" />
                )}
                {soundsMuted ? "Unmute sounds" : "Mute sounds"}
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem
                onClick={() => void onLogout()}
                className="text-destructive data-highlighted:bg-destructive/10"
              >
                <LogOut className="size-4" />
                Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>

        {/* Discord-style Channel / DM Column */}
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col transition-colors",
            isStatusActive
              ? "bg-background text-foreground"
              : "bg-[#f2f3f5] text-[#313338] dark:bg-[#2b2d31] dark:text-[#dbdee1]"
          )}
        >
          {/* Top Search Header */}
          <div className="flex h-12 shrink-0 items-center gap-1.5 border-b border-black/[0.07] px-2.5 dark:border-[#1e1f22]">
            <ChatSearch
              value={searchQuery}
              onChange={onSearchChange}
              placeholder="Find or start a conversation"
              inputRef={searchInputRef}
              className="w-full"
            />
          </div>

          {/* Direct Messages Section Header */}
          <div className="flex shrink-0 items-center justify-between px-3 pt-2.5 pb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5c5e66] dark:text-[#949ba4]">
              Direct Messages
            </span>
            <button
              type="button"
              onClick={onNewChat}
              aria-label="New message"
              title="New message"
              className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-[#5c5e66] transition-colors hover:bg-black/[0.06] hover:text-[#060607] dark:text-[#949ba4] dark:hover:bg-[#35373c] dark:hover:text-white"
            >
              <Plus className="size-3.5" />
            </button>
          </div>

          {/* Filter Pills */}
          <div className="custom-scrollbar flex shrink-0 items-center gap-1 overflow-x-auto border-b border-black/[0.06] px-2.5 pb-2 dark:border-[#1e1f22]">
          {[
            { id: "all" as const, label: "All", count: 0 },
            { id: "unread" as const, label: "Unread", count: unreadChats.length },
            { id: "groups" as const, label: "Groups", count: 0 },
            ...(incomingRequests.length > 0
              ? [
                  {
                    id: "requests" as const,
                    label: "Requests",
                    count: incomingRequests.length,
                  },
                ]
              : []),
            ...(archivedChats.length > 0
              ? [
                  {
                    id: "archived" as const,
                    label: "Archived",
                    count: archivedChats.length,
                  },
                ]
              : []),
          ].map((tab) => {
            const active = effectiveTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-all duration-150",
                  active
                    ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                    : "bg-[#f0f2f5] text-muted-foreground hover:bg-[#e5e8ec] hover:text-foreground dark:bg-white/[0.06] dark:hover:bg-white/[0.1]"
                )}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span
                    className={cn(
                      "flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold",
                      active
                        ? "bg-black/15 text-primary-foreground"
                        : "bg-primary/20 text-foreground"
                    )}
                  >
                    {tab.count > 99 ? "99+" : tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Conversation list */}
        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-2 pt-1.5 pb-2">
          <ChatConversationList
            chats={visibleChats}
            currentUserId={currentUser.id}
            onSelectChat={onSelectChat}
            selectedChatId={selectedChatId}
            isLoading={isLoadingChats}
            hasSearch={Boolean(searchQuery.trim())}
            emptyTitle={emptyState?.title}
            emptyDescription={emptyState?.description}
            onPinToggle={handlePinToggle}
            onMuteToggle={handleMuteToggle}
            onArchiveToggle={
              onToggleArchive
                ? (chat) =>
                    void onToggleArchive(chat.id, !chat.archived).catch(
                      (err) => {
                        onError(
                          err instanceof Error
                            ? err.message
                            : "Unable to update archive"
                        );
                      }
                    )
                : undefined
            }
            onMarkRead={handleMarkRead}
            onLeaveGroup={(chat) => requestGroupAction("leave", chat)}
            onDeleteGroup={(chat) => requestGroupAction("delete", chat)}
            onDeleteConversation={requestConversationDelete}
            draftsByConversation={draftsByConversation}
          />
        </div>

        {/* Discord-style Bottom User Profile Bar */}
        <div className="flex h-[54px] shrink-0 items-center justify-between gap-1.5 border-t border-black/[0.06] bg-[#ebedef] px-2 dark:border-[#1e1f22] dark:bg-[#232428]">
          <button
            type="button"
            onClick={openProfile}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-black/[0.06] dark:hover:bg-[#35373c]"
            aria-label="Open profile"
          >
            <div className="relative shrink-0">
              <Avatar className="size-8">
                <AvatarImage
                  src={currentUser.avatarUrl ?? undefined}
                  alt={currentUser.name}
                />
                <AvatarFallback className="bg-primary/20 text-xs font-semibold text-foreground">
                  {currentUser.name.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-[#ebedef] dark:ring-[#232428]"
              />
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold leading-tight text-[#060607] dark:text-white">
                {currentUser.name}
              </p>
              <p className="truncate text-[11px] leading-tight text-[#5c5e66] dark:text-[#949ba4]">
                @{currentUser.username}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={toggleSoundsMuted}
              aria-label={soundsMuted ? "Unmute sounds" : "Mute sounds"}
              title={soundsMuted ? "Unmute sounds" : "Mute sounds"}
              className="size-8 cursor-pointer rounded-md text-[#4e5058] hover:bg-black/[0.06] hover:text-[#060607] dark:text-[#b5bac1] dark:hover:bg-[#35373c] dark:hover:text-white"
            >
              {soundsMuted ? (
                <BellOff className="size-4 text-destructive" />
              ) : (
                <Bell className="size-4" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={toggleTheme}
              aria-label={resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
              title={resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
              className="size-8 cursor-pointer rounded-md text-[#4e5058] hover:bg-black/[0.06] hover:text-[#060607] dark:text-[#b5bac1] dark:hover:bg-[#35373c] dark:hover:text-white"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="size-4" />
              ) : (
                <Moon className="size-4" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onOpenSettings ? onOpenSettings : openProfile}
              aria-label="Privacy & Settings"
              title="Privacy & Settings"
              className="size-8 cursor-pointer rounded-md text-[#4e5058] hover:bg-black/[0.06] hover:text-[#060607] dark:text-[#b5bac1] dark:hover:bg-[#35373c] dark:hover:text-white"
            >
              <Settings className="size-4" />
            </Button>
          </div>
        </div>
        </div>

      </aside>

      {/* Profile sheet */}
      <Sheet open={profileOpen} onOpenChange={setProfileOpen}>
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
                  aria-label="Close profile"
                />
              }
            >
              <ArrowLeft className="size-5" />
            </SheetClose>
            <SheetTitle className="min-w-0 flex-1 truncate text-[15px] font-semibold">
              Profile
            </SheetTitle>
            <SheetDescription className="sr-only">
              View and edit your profile
            </SheetDescription>
          </div>

          <SheetBody className="space-y-0 px-0 py-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <section className="flex flex-col items-center border-b px-6 pb-5 pt-6 text-center">
              <Avatar className="size-28">
                <AvatarImage
                  src={currentUser.avatarUrl ?? undefined}
                  alt={currentUser.name}
                />
                <AvatarFallback className="bg-primary/20 text-2xl font-semibold text-foreground">
                  {currentUser.name.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>

              <h3 className="mt-4 max-w-full truncate text-xl font-semibold leading-tight">
                {currentUser.name}
              </h3>
              <p className="mt-0.5 max-w-full truncate text-sm text-muted-foreground">
                @{currentUser.username}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 h-7 cursor-pointer rounded-full px-3 text-xs"
                onClick={() => {
                  const origin =
                    typeof window !== "undefined" ? window.location.origin : "";
                  const shareUrl = `${origin}/?chat=@${currentUser.username}`;
                  void navigator.clipboard?.writeText(shareUrl);
                  setCopiedProfileLink(true);
                  setTimeout(() => setCopiedProfileLink(false), 2000);
                }}
              >
                {copiedProfileLink ? (
                  <>
                    <Check className="size-3.5 text-emerald-500" />
                    Link copied
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5" />
                    Share profile link
                  </>
                )}
              </Button>
              <p className="mt-0.5 max-w-full truncate text-sm text-muted-foreground">
                {currentUser.email}
              </p>
            </section>

            <form
              id="profile-form"
              onSubmit={handleSaveProfile}
              className="border-b"
            >
              {profileError && (
                <p className="mx-4 mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {profileError}
                </p>
              )}

              <label
                htmlFor="profile-name"
                className="block border-b px-4 py-2.5"
              >
                <span className="text-xs font-medium text-muted-foreground">
                  Name
                </span>
                <Input
                  id="profile-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-0.5 h-8 rounded-none border-0 bg-transparent px-0 text-[15px] shadow-none focus-visible:border-0 focus-visible:ring-0 md:text-[15px] dark:bg-transparent"
                  required
                />
              </label>

              <label
                htmlFor="profile-username"
                className="block border-b px-4 py-2.5"
              >
                <span className="text-xs font-medium text-muted-foreground">
                  Username
                </span>
                <div className="flex items-center">
                  <span className="text-[15px] text-muted-foreground">@</span>
                  <Input
                    id="profile-username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="h-8 rounded-none border-0 bg-transparent px-0 text-[15px] shadow-none focus-visible:border-0 focus-visible:ring-0 md:text-[15px] dark:bg-transparent"
                    required
                  />
                </div>
              </label>

              <label htmlFor="profile-bio" className="block px-4 py-2.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Bio
                </span>
                <Textarea
                  id="profile-bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={2}
                  className="mt-0.5 min-h-10 resize-none rounded-none border-0 bg-transparent px-0 py-0 text-[15px] shadow-none focus-visible:border-0 focus-visible:ring-0 md:text-[15px] dark:bg-transparent"
                  placeholder="Tell people a little about yourself"
                />
              </label>
            </form>

            <div className="flex items-center justify-between border-b px-4 py-2.5">
              <span className="text-[15px] font-medium">Appearance</span>
              <ThemeToggle />
            </div>

            <div className="flex items-center justify-between border-b px-4 py-2.5">
              <div>
                <span className="text-[15px] font-medium">Notifications</span>
                <p className="text-xs text-muted-foreground">
                  {soundsMuted ? "Message sounds muted" : "Message sounds on"}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={toggleSoundsMuted}
                aria-label={
                  soundsMuted
                    ? "Unmute notification sounds"
                    : "Mute notification sounds"
                }
                aria-pressed={!soundsMuted}
                title={
                  soundsMuted
                    ? "Unmute notification sounds"
                    : "Mute notification sounds"
                }
                className="cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
              >
                {soundsMuted ? (
                  <BellOff className="size-4" />
                ) : (
                  <Bell className="size-4" />
                )}
              </Button>
            </div>

            <UserStatusHistory
              userId={currentUser.id}
              isOwnProfile
              active={profileOpen}
            />

            <button
              type="button"
              onClick={() => void onLogout()}
              className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left text-[15px] font-medium text-destructive transition-colors outline-none hover:bg-destructive/10 focus-visible:bg-destructive/10"
            >
              <LogOut className="size-5" />
              Log out
            </button>
          </SheetBody>

          <SheetFooter className="justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setProfileOpen(false)}
              className="cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="profile-form"
              disabled={saving}
              className="cursor-pointer gap-1.5"
            >
              <Check className="size-4" />
              {saving ? "Saving..." : "Save changes"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Dialog
        open={Boolean(pendingConversationDelete)}
        onOpenChange={(open) => {
          if (!open && !confirmBusy) {
            setPendingConversationDelete(null);
            setConfirmError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete conversation?</DialogTitle>
            <DialogDescription>
              {`This will delete your chat history with "${pendingConversationDelete?.name ?? "this conversation"}" from your conversation list. Other participants' messages and your relationship won't be affected.`}
            </DialogDescription>
          </DialogHeader>

          {confirmError && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {confirmError}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPendingConversationDelete(null)}
              disabled={confirmBusy}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmConversationDelete()}
              disabled={confirmBusy}
            >
              {confirmBusy ? "Please wait..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Group action confirmation */}
      <Dialog
        open={Boolean(pendingGroupAction)}
        onOpenChange={(open) => {
          if (!open && !confirmBusy) {
            setPendingGroupAction(null);
            setConfirmError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {pendingGroupAction?.type === "delete"
                ? "Delete group?"
                : "Leave group?"}
            </DialogTitle>
            <DialogDescription>
              {pendingGroupAction?.type === "delete"
                ? `This will permanently delete "${pendingGroupAction.chat.name}" for everyone.`
                : `You will stop receiving messages from "${pendingGroupAction?.chat.name ?? "this group"}".`}
            </DialogDescription>
          </DialogHeader>

          {confirmError && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {confirmError}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPendingGroupAction(null)}
              disabled={confirmBusy}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={
                pendingGroupAction?.type === "delete" ? "destructive" : "default"
              }
              onClick={() => void handleConfirmGroupAction()}
              disabled={confirmBusy}
            >
              {confirmBusy
                ? "Please wait..."
                : pendingGroupAction?.type === "delete"
                  ? "Delete group"
                  : "Leave group"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ChatRightPannel;
