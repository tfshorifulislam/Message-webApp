"use client";

import { useMemo, useState } from "react";
import {
  Bell,
  LogOut,
  MessageCircle,
  Plus,
  Settings,
  Users,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { CallinkMark, CallinkWordmark } from "@/components/brand/CallinkLogo";
import ChatConversationList from "./ChatConversationList";
import { ChatSearch } from "./ChatSearch";
import { ThemeToggle } from "./ThemeToggle";
import { RightPannelProps } from "@/types/chat";
import { cn } from "@/lib/utils";

type ConversationFilter = "all" | "unread" | "groups";

const filters: { id: ConversationFilter; label: string; icon: typeof MessageCircle }[] = [
  { id: "all", label: "All", icon: MessageCircle },
  { id: "unread", label: "Unread", icon: Bell },
  { id: "groups", label: "Groups", icon: Users },
];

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
}: RightPannelProps) => {
  const [profileOpen, setProfileOpen] = useState(false);
  const [filter, setFilter] = useState<ConversationFilter>("all");
  const [name, setName] = useState(currentUser.name);
  const [username, setUsername] = useState(currentUser.username);
  const [bio, setBio] = useState(currentUser.bio);
  const [saving, setSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const unreadConversations = useMemo(
    () => chats.filter((chat) => chat.unreadCount > 0).length,
    [chats]
  );
  const groupsCount = useMemo(
    () => chats.filter((chat) => chat.type === "group").length,
    [chats]
  );

  const visibleChats = useMemo(() => {
    if (filter === "unread") {
      return chats.filter((chat) => chat.unreadCount > 0);
    }
    if (filter === "groups") {
      return chats.filter((chat) => chat.type === "group");
    }
    return chats;
  }, [chats, filter]);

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

  const filterCounts: Record<ConversationFilter, number> = {
    all: chats.length,
    unread: unreadConversations,
    groups: groupsCount,
  };

  return (
    <>
      <div className="flex h-full min-h-0">
        {/* Desktop navigation rail */}
        <nav
          aria-label="Primary"
          className="hidden w-[72px] shrink-0 flex-col items-center gap-2 border-r border-white/10 bg-secondary px-2 py-4 text-secondary-foreground md:flex dark:bg-[#101b22]"
        >
          <CallinkMark className="size-10" title="Callink" />

          <div className="mt-4 flex flex-col items-center gap-1.5">
            {filters.map((item) => {
              const Icon = item.icon;
              const isActive = filter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  aria-label={item.label}
                  aria-pressed={isActive}
                  title={item.label}
                  className={cn(
                    "relative flex size-11 cursor-pointer items-center justify-center rounded-xl transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/70",
                    isActive
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-white/60 hover:bg-white/10 hover:text-white"
                  )}
                >
                  <Icon className="size-5" />
                  {item.id === "unread" && unreadConversations > 0 && !isActive ? (
                    <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                      {unreadConversations > 9 ? "9+" : unreadConversations}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="mt-auto flex flex-col items-center gap-1.5">
            <ThemeToggle className="size-10 text-white/60 hover:bg-white/10 hover:text-white" />
            <button
              type="button"
              onClick={openProfile}
              aria-label="Open profile settings"
              title="Profile settings"
              className="relative cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
            >
              <Avatar className="size-10 ring-2 ring-white/15">
                <AvatarImage
                  src={currentUser.avatarUrl ?? undefined}
                  alt={currentUser.name}
                />
                <AvatarFallback className="bg-white/10 text-white">
                  {currentUser.name.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-secondary bg-primary dark:border-[#101b22]" />
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => void onLogout()}
              aria-label="Log out"
              title="Log out"
              className="size-10 cursor-pointer rounded-full text-white/50 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="size-4" />
            </Button>
          </div>
        </nav>

        {/* Conversation panel */}
        <aside className="flex h-full w-full min-w-0 flex-col overflow-hidden border-r bg-surface md:w-[340px] lg:w-[380px]">
          {/* Mobile top bar */}
          <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] md:hidden">
            <CallinkWordmark subtitle="Private messaging" />
            <div className="flex items-center gap-0.5">
              <ThemeToggle className="size-9" />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onNewGroup}
                aria-label="New group"
                title="New group"
                className="size-9 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
              >
                <Users className="size-5" />
              </Button>
              <Button
                type="button"
                size="icon"
                onClick={onNewChat}
                aria-label="New chat"
                title="New chat"
                className="size-9 cursor-pointer rounded-full"
              >
                <Plus className="size-5" />
              </Button>
            </div>
          </div>

          {/* Desktop header */}
          <div className="hidden shrink-0 items-end justify-between gap-3 px-5 pb-3 pt-5 md:flex">
            <div className="min-w-0">
              <h2 className="text-lg font-bold tracking-tight">Messages</h2>
              <p className="truncate text-xs text-muted-foreground">
                {chats.length} conversation{chats.length === 1 ? "" : "s"}
                {unreadConversations > 0
                  ? ` · ${unreadConversations} unread`
                  : ""}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={onNewGroup}
                aria-label="New group"
                title="New group"
                className="size-9 cursor-pointer rounded-full"
              >
                <Users className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                onClick={onNewChat}
                aria-label="New chat"
                title="New chat"
                className="size-9 cursor-pointer rounded-full"
              >
                <Plus className="size-4" />
              </Button>
            </div>
          </div>

          {/* Search */}
          <div className="shrink-0 px-3 pb-2 md:px-5">
            <ChatSearch value={searchQuery} onChange={onSearchChange} />
          </div>

          {/* Filters */}
          <div className="shrink-0 px-3 pb-2 md:px-5">
            <div
              role="tablist"
              aria-label="Conversation filters"
              className="flex items-center gap-1 rounded-xl bg-muted/70 p-1"
            >
              {filters.map((item) => {
                const isActive = filter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setFilter(item.id)}
                    className={cn(
                      "flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                      isActive
                        ? "bg-surface text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span>{item.label}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none",
                        isActive
                          ? "bg-primary text-primary-foreground"
                          : "bg-background/60 text-muted-foreground"
                      )}
                    >
                      {filterCounts[item.id]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conversation list */}
          <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            <ChatConversationList
              chats={visibleChats}
              onSelectChat={onSelectChat}
              selectedChatId={selectedChatId}
              isLoading={isLoadingChats}
              hasSearch={Boolean(searchQuery.trim())}
            />
          </div>

          {/* Desktop profile footer */}
          <div className="hidden shrink-0 items-center justify-between gap-2 border-t px-4 py-3 md:flex">
            <button
              type="button"
              onClick={openProfile}
              className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              aria-label="Open profile settings"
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
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {currentUser.name}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  @{currentUser.username}
                </p>
              </div>
            </button>

            <div className="flex shrink-0 items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
                onClick={openProfile}
                aria-label="Profile settings"
                title="Profile settings"
              >
                <Settings className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 cursor-pointer rounded-full text-muted-foreground hover:text-destructive"
                onClick={() => void onLogout()}
                aria-label="Log out"
                title="Log out"
              >
                <LogOut className="size-4" />
              </Button>
            </div>
          </div>
        </aside>
      </div>

      <Sheet open={profileOpen} onOpenChange={setProfileOpen}>
        <SheetContent side="right" className="sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Your profile</SheetTitle>
            <SheetDescription>{currentUser.email}</SheetDescription>
          </SheetHeader>

          <SheetBody>
            <div className="flex items-center gap-3 rounded-2xl border bg-muted/40 p-3">
              <Avatar className="size-14">
                <AvatarImage
                  src={currentUser.avatarUrl ?? undefined}
                  alt={currentUser.name}
                />
                <AvatarFallback className="bg-primary/25 text-lg font-semibold text-foreground">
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
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-foreground">
                  <span className="size-1.5 rounded-full bg-primary" />
                  Active now
                </span>
              </div>
            </div>

            <form
              id="profile-form"
              onSubmit={handleSaveProfile}
              className="space-y-3"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="profile-name"
                  className="text-xs font-semibold text-muted-foreground"
                >
                  Name
                </label>
                <Input
                  id="profile-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-10"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-username"
                  className="text-xs font-semibold text-muted-foreground"
                >
                  Username
                </label>
                <Input
                  id="profile-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="h-10"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-bio"
                  className="text-xs font-semibold text-muted-foreground"
                >
                  Bio
                </label>
                <Textarea
                  id="profile-bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={3}
                  className="resize-none"
                  placeholder="Tell people a little about yourself"
                />
              </div>

              {profileError && (
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {profileError}
                </p>
              )}
            </form>

            <div className="space-y-1 rounded-2xl border p-2">
              <p className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Appearance
              </p>
              <ThemeToggle showLabel />
            </div>
          </SheetBody>

          <SheetFooter className="justify-between">
            <Button
              type="button"
              variant="ghost"
              className="cursor-pointer gap-1.5 text-destructive hover:text-destructive"
              onClick={() => void onLogout()}
            >
              <LogOut className="size-4" />
              Log out
            </Button>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setProfileOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="profile-form"
                disabled={saving}
              >
                {saving ? "Saving..." : "Save changes"}
              </Button>
            </div>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
};

export default ChatRightPannel;
