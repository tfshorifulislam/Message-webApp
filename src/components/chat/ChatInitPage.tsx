import { LockKeyhole, MessageCircle, Phone, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CallinkMark } from "@/components/brand/CallinkLogo";
import { SearchModal } from "@/types/chat";

const ChatInitPage = ({ onNewChat }: SearchModal) => {
  return (
    <main className="chat-wallpaper flex h-full w-full flex-col items-center justify-center px-6 text-center">
      <div className="flex max-w-md flex-col items-center">
        <div className="relative">
          <div className="absolute inset-0 -z-10 rounded-[2rem] bg-primary/25 blur-2xl" />
          <CallinkMark className="size-20 rounded-[1.75rem]" title="Callink" />
        </div>

        <h2 className="mt-7 text-balance text-2xl font-bold tracking-tight">
          Welcome to Callink
        </h2>

        <p className="mt-2 max-w-sm text-balance text-sm leading-6 text-muted-foreground">
          Pick a conversation from the sidebar or start a new chat. Your
          messages, groups, and calls live in one calm place.
        </p>

        <Button
          className="mt-6 cursor-pointer rounded-full px-5"
          size="lg"
          onClick={onNewChat}
        >
          <MessageCircle className="size-4" />
          Start a new chat
        </Button>

        <div className="mt-10 grid w-full grid-cols-3 gap-2">
          {[
            { icon: MessageCircle, label: "Direct chats" },
            { icon: Users, label: "Group rooms" },
            { icon: Phone, label: "Calls" },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="flex flex-col items-center gap-2 rounded-2xl border bg-surface/80 px-2 py-4 text-xs font-medium text-muted-foreground shadow-sm"
              >
                <Icon className="size-5 text-foreground" />
                {item.label}
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex items-center gap-2 rounded-full border bg-surface/80 px-4 py-2 text-xs text-muted-foreground shadow-sm">
          <LockKeyhole className="size-3.5" />
          <span>Private and secure messaging</span>
        </div>
      </div>
    </main>
  );
};

export default ChatInitPage;
