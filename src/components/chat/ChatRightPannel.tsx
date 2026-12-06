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
  Moon,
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
      <aside className="relative flex h-full w-full min-w-0 flex-col overflow-hidden rounded-2xl bg-white text-sidebar-foreground shadow-[0_1px_3px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06] dark:bg-sidebar dark:shadow-none dark:ring-white/10 md:w-[350px] lg:w-[372px]">
        {/* Header: Hamburger button | Search bar */}
        <div className="flex shrink-0 items-center gap-2 px-3 pb-2 pt-2.5">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-9 shrink-0 cursor-pointer rounded-full text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                  aria-label="Open menu"
                  title="Menu"
                />
              }
            >
              <Menu className="size-[18px]" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" sideOffset={6} className="w-60">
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

          <ChatSearch
            value={searchQuery}
            onChange={onSearchChange}
            placeholder="Search or start a new chat"
            inputRef={searchInputRef}
            className="w-auto min-w-0 flex-1"
          />

          {onOpenStatus ? (
            <button
              type="button"
              onClick={onOpenStatus}
              aria-label="Open Status feed"
              aria-pressed={isStatusActive}
              title="View and create Status posts"
              className={cn(
                "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors",
                isStatusActive
                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                  : "border-border/70 bg-[#f0f2f5] text-foreground hover:bg-[#e5e8ec] dark:bg-white/[0.06] dark:hover:bg-white/[0.12]"
              )}
            >
              <CircleDot
                className={cn(
                  "size-3.5",
                  isStatusActive ? "text-primary-foreground" : "text-primary"
                )}
              />
              <span>Status</span>
            </button>
          ) : (
            <Link
              href="/status"
              aria-label="Open Status feed"
              title="View and create Status posts"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-[#f0f2f5] px-3 text-xs font-semibold text-foreground transition-colors hover:bg-[#e5e8ec] dark:bg-white/[0.06] dark:hover:bg-white/[0.12]"
            >
              <CircleDot className="size-3.5 text-primary" />
              <span>Status</span>
            </Link>
          )}
        </div>

        {/* WhatsApp-Inspired Filter Pills */}
        <div className="custom-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border/50 px-3 pb-2">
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
        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-1.5 pt-1 pb-20">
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

        {/* Floating Compose Button */}
        <Button
          type="button"
          size="icon"
          onClick={onNewChat}
          aria-label="New message"
          title="New message"
          className="absolute bottom-4 right-4 z-10 size-12 cursor-pointer rounded-full bg-primary text-primary-foreground shadow-md shadow-black/10 ring-1 ring-black/[0.06] transition-all duration-150 hover:scale-105 hover:shadow-lg active:scale-95"
        >
          <SquarePen className="size-5" />
        </Button>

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
