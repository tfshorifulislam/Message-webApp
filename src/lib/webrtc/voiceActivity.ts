import type { CSSProperties } from "react";
import type { Room } from "livekit-client";

export function normalizeAudioLevel(
  rawLevel: number,
  isSpeaking: boolean,
  isMuted?: boolean
): number {
  if (isMuted) return 0;
  if (!isSpeaking && rawLevel < 0.02) return 0;
  const clamped = Math.max(0, Math.min(1, rawLevel));
  if (clamped < 0.015 && !isSpeaking) return 0;
  return Math.min(1, Math.pow(Math.max(clamped, isSpeaking ? 0.08 : 0), 0.65));
}

export function readRoomAudioLevels(room: Room): Record<string, number> {
  const levels: Record<string, number> = {};
  const lp = room.localParticipant;
  if (lp.identity) {
    levels[lp.identity] = normalizeAudioLevel(
      lp.audioLevel,
      lp.isSpeaking,
      !lp.isMicrophoneEnabled
    );
  }
  for (const rp of room.remoteParticipants.values()) {
    levels[rp.identity] = normalizeAudioLevel(
      rp.audioLevel,
      rp.isSpeaking,
      !rp.isMicrophoneEnabled
    );
  }
  return levels;
}

export function haveAudioLevelsChanged(
  prev: Record<string, number>,
  next: Record<string, number>,
  epsilon = 0.025
): boolean {
  const prevKeys = Object.keys(prev);
  const nextKeys = Object.keys(next);
  if (prevKeys.length !== nextKeys.length) return true;
  for (const key of nextKeys) {
    const a = prev[key] ?? 0;
    const b = next[key] ?? 0;
    if ((a === 0) !== (b === 0) || Math.abs(a - b) >= epsilon) {
      return true;
    }
  }
  return false;
}

export function getVoiceRingStyle(level: number): CSSProperties | undefined {
  if (level <= 0.01) return undefined;
  const spread = (2 + level * 4).toFixed(1);
  const alpha = (0.35 + level * 0.45).toFixed(2);
  return {
    boxShadow: `0 0 0 ${spread}px rgba(52, 211, 153, ${alpha})`,
  };
}
