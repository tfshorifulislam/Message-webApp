"use client";

import { useState } from "react";
import { LogOut, MessageCirclePlus, Settings, Users } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import ChatConversationList from "./ChatConversationList";
import { ChatSearch } from "./ChatSearch";
import { RightPannelProps } from "@/types/chat";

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
}: RightPannelProps) => {
  const [profileOpen, setProfileOpen] = useState(false);
  const [name, setName] = useState(currentUser.name);
  const [username, setUsername] = useState(currentUser.username);
  const [bio, setBio] = useState(currentUser.bio);
  const [saving, setSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const openProfileModal = () => {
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

  return (
    <>
      <aside className="flex h-full w-full shrink-0 flex-col overflow-hidden bg-background px-3 pb-[env(safe-area-inset-bottom)] sm:px-5 md:w-72 md:border-r lg:w-80 xl:w-96">
        {/* Header */}
        <div className="flex items-center justify-between pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 md:pt-3">
          <h3 className="text-base font-semibold">Chat</h3>

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              onClick={onNewGroup}
              size="icon"
              className="size-10 cursor-pointer rounded-full text-muted-foreground hover:text-foreground sm:size-9"
              aria-label="New group"
              title="New group"
            >
              <Users className="size-5" />
            </Button>

            <Button
              variant="ghost"
              onClick={onNewChat}
              size="icon"
              className="size-10 cursor-pointer rounded-full text-muted-foreground hover:text-foreground sm:size-9"
              aria-label="New chat"
              title="New chat"
            >
              <MessageCirclePlus className="size-5" />
            </Button>
          </div>
        </div>

        {/* Search */}
        <div className="shrink-0">
          <ChatSearch value={searchQuery} onChange={onSearchChange} />
        </div>

        {/* Conversation List */}
        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
          <ChatConversationList
            chats={chats}
            onSelectChat={onSelectChat}
            selectedChatId={selectedChatId}
          />
        </div>

        {/* Current User Profile Footer */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar className="size-9 shrink-0">
              <AvatarImage
                src={currentUser.avatarUrl ?? undefined}
                alt={currentUser.name}
              />
              <AvatarFallback>
                {currentUser.name.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{currentUser.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                @{currentUser.username}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
              onClick={openProfileModal}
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

      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Profile</DialogTitle>
            <DialogDescription>{currentUser.email}</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Name
              </label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Username
              </label>
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Bio
              </label>
              <Textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={3}
                className="resize-none"
              />
            </div>

            {profileError && (
              <p className="text-xs text-destructive">{profileError}</p>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setProfileOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save changes"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ChatRightPannel;
