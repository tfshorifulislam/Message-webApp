"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { notificationSounds } from "@/lib/audio/notificationSounds";

const subscribe = (listener: () => void) =>
  notificationSounds.subscribe(listener);
const getSnapshot = () => notificationSounds.isMuted();
const getServerSnapshot = () => false;

/**
 * Subscribes to persisted message notification mute/unmute state in a
 * hydration-safe manner.
 */
export function useNotificationSoundSettings() {
  const muted = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    notificationSounds.syncFromStorage();
  }, []);

  const setMuted = useCallback((next: boolean) => {
    notificationSounds.setMuted(next);
  }, []);

  const toggleMuted = useCallback(() => {
    return notificationSounds.toggleMuted();
  }, []);

  return { muted, setMuted, toggleMuted };
}
