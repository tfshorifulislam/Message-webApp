"use client";

import { useState } from "react";
import { Bell, Check, Palette, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CHAT_WALLPAPERS } from "@/lib/wallpapers";
import type { UserPrivacySettings } from "@/types/chat";
import { cn } from "@/lib/utils";

type PrivacySettingsModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: UserPrivacySettings;
  wallpaperId: string;
  onChangeWallpaper: (id: string) => void;
  onUpdateSettings: (partial: Partial<UserPrivacySettings>) => Promise<void>;
};

export default function PrivacySettingsModal({
  open,
  onOpenChange,
  settings,
  wallpaperId,
  onChangeWallpaper,
  onUpdateSettings,
}: PrivacySettingsModalProps) {
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const toggleSetting = async (key: keyof UserPrivacySettings) => {
    setSavingKey(key);
    try {
      await onUpdateSettings({ [key]: !settings[key] });
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Privacy, Notifications & Appearance</DialogTitle>
          <DialogDescription>
            Customize your Callink privacy preferences, alerts, and chat
            wallpaper.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <section className="space-y-2">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Shield className="size-3.5" />
              Privacy
            </h4>
            {[
              {
                key: "showOnlineStatus" as const,
                label: "Show online status",
              },
              {
                key: "showLastSeen" as const,
                label: "Show last seen timestamp",
              },
              {
                key: "showReadReceipts" as const,
                label: "Send read receipts",
              },
            ].map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between rounded-xl border border-border px-3 py-2"
              >
                <span className="text-sm font-medium">{item.label}</span>
                <Button
                  type="button"
                  size="sm"
                  variant={settings[item.key] ? "default" : "outline"}
                  disabled={savingKey === item.key}
                  onClick={() => void toggleSetting(item.key)}
                  className="h-7 cursor-pointer rounded-full px-3 text-xs"
                >
                  {settings[item.key] ? "On" : "Off"}
                </Button>
              </div>
            ))}
          </section>

          <section className="space-y-2">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Bell className="size-3.5" />
              Notifications
            </h4>
            {[
              {
                key: "soundsEnabled" as const,
                label: "Message & call sounds",
              },
              {
                key: "desktopNotifications" as const,
                label: "Desktop alerts",
              },
              {
                key: "previewText" as const,
                label: "Show message preview",
              },
            ].map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between rounded-xl border border-border px-3 py-2"
              >
                <span className="text-sm font-medium">{item.label}</span>
                <Button
                  type="button"
                  size="sm"
                  variant={settings[item.key] ? "default" : "outline"}
                  disabled={savingKey === item.key}
                  onClick={() => void toggleSetting(item.key)}
                  className="h-7 cursor-pointer rounded-full px-3 text-xs"
                >
                  {settings[item.key] ? "On" : "Off"}
                </Button>
              </div>
            ))}
          </section>

          <section className="space-y-2">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Palette className="size-3.5" />
              Chat Wallpaper
            </h4>
            <div className="grid grid-cols-5 gap-2">
              {CHAT_WALLPAPERS.map((wp) => {
                const active = wallpaperId === wp.id;
                return (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={() => onChangeWallpaper(wp.id)}
                    title={wp.label}
                    className={cn(
                      "flex h-11 cursor-pointer items-center justify-center rounded-xl border-2 transition-transform hover:scale-105",
                      active ? "border-primary ring-2 ring-primary/30" : "border-border"
                    )}
                    style={{ backgroundColor: wp.previewColor }}
                  >
                    {active && <Check className="size-4 text-[#101820]" />}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
