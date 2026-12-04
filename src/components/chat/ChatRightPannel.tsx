"use client";

import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bell,
  Check,
  Contact,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Plus,
  Search,
  Settings,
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
import { CallinkMark } from "@/components/brand/CallinkLogo";
import { useTheme } from "@/components/providers/ThemeProvider";
import ChatConversationList from "./ChatConversationList";
import { ChatSearch } from "./ChatSearch";
import { ThemeToggle } from "./ThemeToggle";
import type { Chat, RightPannelProps } from "@/types/chat";
import { cn } from "@/lib/utils";

type ConversationFilter = "all" | "unread" | "personal" | "groups";

const filters: {
  id: ConversationFilter;
  label: string;
  icon: typeof MessageCircle;
}[] = [
  { id: "all", label: "All", icon: MessageCircle },
  { id: "unread", label: "Unread", icon: Bell },
  { id: "personal", label: "Personal", icon: UserRound },
  { id: "groups", label: "Groups", icon: Users },
];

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
  onMarkRead,
  onLeaveGroup,
  onDeleteGroup,
  onError,
}: RightPannelProps) => {
  const { resolvedTheme, toggleTheme } = useTheme();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [profileOpen, setProfileOpen] = useState(false);
  const [filter, setFilter] = useState<ConversationFilter>("all");
  const [name, setName] = useState(currentUser.name);
  const [username, setUsername] = useState(currentUser.username);
  const [bio, setBio] = useState(currentUser.bio);
  const [saving, setSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [pendingGroupAction, setPendingGroupAction] =
    useState<PendingGroupAction>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const unreadChats = useMemo(
    () => chats.filter((chat) => chat.unreadCount > 0),
    [chats]
  );
  const personalChats = useMemo(
    () => chats.filter((chat) => chat.type === "private"),
    [chats]
  );
  const groupChats = useMemo(
    () => chats.filter((chat) => chat.type === "group"),
    [chats]
  );

  const visibleChats = useMemo(() => {
    if (filter === "unread") return unreadChats;
    if (filter === "personal") return personalChats;
    if (filter === "groups") return groupChats;
    return chats;
  }, [chats, filter, groupChats, personalChats, unreadChats]);

  const filterUnreadCounts: Record<ConversationFilter, number> = {
    all: unreadChats.length,
    unread: unreadChats.length,
    personal: personalChats.filter((chat) => chat.unreadCount > 0).length,
    groups: groupChats.filter((chat) => chat.unreadCount > 0).length,
  };

  const emptyState = useMemo(() => {
    if (searchQuery.trim()) {
      return {
        title: "No matches found",
        description: "Try a different name or username.",
      };
    }
    if (filter === "unread") {
      return {
        title: "You're all caught up",
        description: "No unread conversations right now.",
      };
    }
    if (filter === "personal") {
      return {
        title: "No personal chats yet",
        description: "Start a new chat to begin a conversation.",
      };
    }
    if (filter === "groups") {
      return {
        title: "No groups yet",
        description: "Create a group to bring people together.",
      };
    }
    return undefined;
  }, [filter, searchQuery]);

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
      <aside className="flex h-full w-full min-w-0 flex-col overflow-hidden border-r border-border bg-sidebar text-sidebar-foreground md:w-[360px] lg:w-[380px]">
        {/* Header */}
        <div className="flex shrink-0 items-center gap-0.5 px-2 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-3">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-9 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
                  aria-label="Open menu"
                  title="Menu"
                />
              }
            >
              <Menu className="size-5" />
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
              <DropdownMenuItem onClick={openProfile}>
                <Settings className="size-4" />
                Settings
              </DropdownMenuItem>
              <DropdownMenuItem onClick={toggleTheme}>
                {resolvedTheme === "dark" ? (
                  <Sun className="size-4" />
                ) : (
                  <Moon className="size-4" />
                )}
                {resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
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

          <div className="mx-1.5 flex min-w-0 items-center gap-2">
            <CallinkMark className="size-8" />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[15px] font-bold tracking-tight">
                Callink
              </p>
              <p className="truncate text-[11px] font-medium text-muted-foreground">
                Messenger
              </p>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => searchInputRef.current?.focus()}
              aria-label="Search conversations"
              title="Search"
              className="size-9 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
            >
              <Search className="size-5" />
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    size="icon"
                    className="size-9 cursor-pointer rounded-full"
                    aria-label="New chat or group"
                    title="New chat"
                  />
                }
              >
                <Plus className="size-5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={6} className="min-w-44">
                <DropdownMenuItem onClick={onNewChat}>
                  <MessageCircle className="size-4" />
                  New chat
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onNewGroup}>
                  <Users className="size-4" />
                  New group
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Search */}
        <div className="shrink-0 px-2.5 pb-2 sm:px-3">
          <ChatSearch
            value={searchQuery}
            onChange={onSearchChange}
            placeholder="Search chats and groups"
            inputRef={searchInputRef}
          />
        </div>

        {/* Filters */}
        <div className="shrink-0 px-2.5 pb-2 sm:px-3">
          <div
            role="tablist"
            aria-label="Conversation filters"
            className="no-scrollbar flex items-center gap-1 overflow-x-auto"
          >
            {filters.map((item) => {
              const Icon = item.icon;
              const isActive = filter === item.id;
              const unreadCount = filterUnreadCounts[item.id];

              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setFilter(item.id)}
                  className={cn(
                    "flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                    isActive
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Icon className="size-3.5" />
                  <span>{item.label}</span>
                  {unreadCount > 0 && (
                    <span
                      className={cn(
                        "flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none",
                        isActive
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Conversation list */}
        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-2">
          <ChatConversationList
            chats={visibleChats}
            onSelectChat={onSelectChat}
            selectedChatId={selectedChatId}
            isLoading={isLoadingChats}
            hasSearch={Boolean(searchQuery.trim())}
            emptyTitle={emptyState?.title}
            emptyDescription={emptyState?.description}
            onPinToggle={handlePinToggle}
            onMarkRead={handleMarkRead}
            onLeaveGroup={(chat) => requestGroupAction("leave", chat)}
            onDeleteGroup={(chat) => requestGroupAction("delete", chat)}
          />
        </div>

        {/* Compact profile footer */}
        <div className="hidden shrink-0 border-t border-border px-3 py-2 md:block">
          <button
            type="button"
            onClick={openProfile}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/60"
            aria-label="Open profile and settings"
          >
            <Avatar className="size-9 shrink-0">
              <AvatarImage
                src={currentUser.avatarUrl ?? undefined}
                alt={currentUser.name}
              />
              <AvatarFallback className="bg-primary/20 text-foreground">
                {currentUser.name.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {currentUser.name}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                @{currentUser.username}
              </p>
            </div>
            <Settings className="size-4 shrink-0 text-muted-foreground" />
          </button>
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
