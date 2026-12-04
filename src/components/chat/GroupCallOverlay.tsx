"use client";

import { useEffect, useRef, useState } from "react";
import {
  Eye,
  EyeOff,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Wifi,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import type { GroupCallIncomingPayload } from "@/lib/socket";
import type { VideoQualityProfile } from "@/lib/webrtc/adaptiveQuality";
import type {
  ActiveGroupCallSummary,
  GroupCallParticipant,
  GroupCallUiState,
} from "@/types/chat";

type GroupCallOverlayProps = {
  currentUserId: string;
  groupCallState: GroupCallUiState;
  activeGroupCall: ActiveGroupCallSummary | null;
  incomingGroupCall: GroupCallIncomingPayload | null;
  participants: GroupCallParticipant[];
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  speakingUsers: Record<string, boolean>;
  isMuted: boolean;
  isCameraOff: boolean;
  isIncomingVideoDisabled: boolean;
  isSwitchingCamera: boolean;
  elapsedSeconds: number;
  endReason: string | null;
  callError: string | null;
  videoQuality: VideoQualityProfile;
  audioOutputDevices: MediaDeviceInfo[];
  selectedAudioOutputId: string;
  onSelectAudioOutput: (deviceId: string) => void;
  onJoinIncoming: (callId: string) => void;
  onDeclineIncoming: () => void;
  onLeave: () => void;
  onEndForAll: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onToggleIncomingVideo: () => void;
  onSwitchCamera: () => void;
};

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function ParticipantTile({
  participant,
  isSelf,
  isVideoCall,
  stream,
  isSpeaking,
  speakerMuted,
  audioOutputId,
}: {
  participant: GroupCallParticipant;
  isSelf: boolean;
  isVideoCall: boolean;
  stream: MediaStream | null;
  isSpeaking: boolean;
  speakerMuted: boolean;
  audioOutputId: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const hasVideo =
    isVideoCall &&
    !participant.isCameraOff &&
    Boolean(stream && stream.getVideoTracks().length > 0);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = hasVideo ? stream : null;
    }
  }, [hasVideo, stream]);

  useEffect(() => {
    if (isSelf) return;
    const el = audioRef.current;
    if (!el) return;
    el.srcObject = stream;
    el.muted = speakerMuted;

    const sinkEl = el as HTMLAudioElement & {
      setSinkId?: (id: string) => Promise<void>;
    };
    if (audioOutputId && typeof sinkEl.setSinkId === "function") {
      void sinkEl.setSinkId(audioOutputId).catch(() => {});
    }
  }, [audioOutputId, isSelf, speakerMuted, stream]);

  return (
    <div
      className={`relative flex aspect-video min-h-[160px] flex-col items-center justify-center overflow-hidden rounded-2xl border bg-zinc-900/90 p-4 transition-all ${
        isSpeaking
          ? "border-emerald-400 ring-2 ring-emerald-400/70"
          : "border-white/10"
      }`}
    >
      {!isSelf && <audio ref={audioRef} autoPlay playsInline />}

      {hasVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isSelf || speakerMuted}
          className={`absolute inset-0 h-full w-full object-cover ${
            isSelf ? "-scale-x-100" : ""
          }`}
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-2">
          <div
            className={`rounded-full p-1 transition-all ${
              isSpeaking ? "ring-4 ring-emerald-400/50" : ""
            }`}
          >
            <Avatar className="size-16 sm:size-20">
              <AvatarImage
                src={participant.avatarUrl ?? undefined}
                alt={participant.name}
              />
              <AvatarFallback className="bg-zinc-800 text-lg text-white">
                {participant.name.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
          </div>
          {isSpeaking && (
            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              Speaking
            </span>
          )}
        </div>
      )}

      {/* Status & Name Bar */}
      <div className="absolute inset-x-2.5 bottom-2.5 flex items-center justify-between gap-2 rounded-lg bg-black/55 px-2.5 py-1.5 text-xs text-white backdrop-blur-sm">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-medium">
            {participant.name} {isSelf ? "(You)" : ""}
          </span>
          {participant.connectionStatus !== "connected" && (
            <span className="shrink-0 rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] text-amber-200">
              {participant.connectionStatus}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {participant.isMuted ? (
            <MicOff className="size-3.5 text-rose-400" />
          ) : (
            <Mic
              className={`size-3.5 ${
                isSpeaking ? "text-emerald-400" : "text-white/80"
              }`}
            />
          )}
        </div>
      </div>
    </div>
  );
}

const GroupCallOverlay = ({
  currentUserId,
  groupCallState,
  activeGroupCall,
  incomingGroupCall,
  participants,
  localStream,
  remoteStreams,
  speakingUsers,
  isMuted,
  isCameraOff,
  isIncomingVideoDisabled,
  isSwitchingCamera,
  elapsedSeconds,
  endReason,
  callError,
  videoQuality,
  audioOutputDevices,
  selectedAudioOutputId,
  onSelectAudioOutput,
  onJoinIncoming,
  onDeclineIncoming,
  onLeave,
  onEndForAll,
  onToggleMute,
  onToggleCamera,
  onToggleIncomingVideo,
  onSwitchCamera,
}: GroupCallOverlayProps) => {
  const [speakerMuted, setSpeakerMuted] = useState(false);

  if (groupCallState === "idle") {
    return null;
  }

  // Incoming group call prompt
  if (groupCallState === "ringing" && incomingGroupCall) {
    const { summary, caller } = incomingGroupCall;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
        <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-zinc-950 p-6 text-center text-white shadow-2xl">
          <div className="mx-auto mb-3 flex size-16 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
            {summary.callType === "video" ? (
              <Video className="size-7" />
            ) : (
              <Phone className="size-7" />
            )}
          </div>
          <p className="text-xs font-medium uppercase tracking-wider text-emerald-400">
            Incoming Group {summary.callType === "video" ? "Video" : "Audio"}{" "}
            Call
          </p>
          <h3 className="mt-1 text-lg font-semibold">
            {summary.conversationName}
          </h3>
          <p className="mt-1 text-sm text-zinc-400">
            Started by {caller.name} • {summary.participantCount} in call
          </p>

          <div className="mt-6 flex items-center justify-center gap-4">
            <Button
              type="button"
              variant="destructive"
              className="h-12 flex-1 cursor-pointer rounded-full"
              onClick={onDeclineIncoming}
            >
              <PhoneOff className="mr-2 size-4" />
              Decline
            </Button>
            <Button
              type="button"
              className="h-12 flex-1 cursor-pointer rounded-full bg-emerald-600 text-white hover:bg-emerald-500"
              onClick={() => onJoinIncoming(summary.callId)}
            >
              <Phone className="mr-2 size-4" />
              Join
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const isVideoCall = activeGroupCall?.callType === "video";
  const isHost = activeGroupCall?.callerId === currentUserId;
  const gridColsClass =
    participants.length <= 1
      ? "grid-cols-1 max-w-2xl"
      : participants.length === 2
        ? "grid-cols-1 sm:grid-cols-2 max-w-4xl"
        : participants.length <= 4
          ? "grid-cols-1 sm:grid-cols-2 max-w-5xl"
          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-w-6xl";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-zinc-950 text-white">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-base font-semibold sm:text-lg">
              {activeGroupCall?.conversationName || "Group Call"}
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-xs">
              <Users className="size-3" />
              {participants.length}
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            {groupCallState === "connecting"
              ? "Connecting..."
              : groupCallState === "ended"
                ? endReason || "Call ended"
                : `${isVideoCall ? "Video" : "Audio"} call • ${formatDuration(
                    elapsedSeconds
                  )}`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isVideoCall && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs text-zinc-200">
              <Wifi className="size-3.5 text-emerald-400" />
              {videoQuality.label}
            </span>
          )}
        </div>
      </header>

      {callError && (
        <div className="mx-4 mt-3 rounded-lg border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-center text-xs text-rose-200 sm:mx-6">
          {callError}
        </div>
      )}

      {/* Participant Grid */}
      <main className="flex flex-1 items-center justify-center overflow-y-auto p-4 sm:p-6">
        <div className={`grid w-full gap-3 sm:gap-4 ${gridColsClass}`}>
          {participants.map((p) => {
            const isSelf = p.userId === currentUserId;
            const stream = isSelf ? localStream : remoteStreams[p.userId] ?? null;
            return (
              <ParticipantTile
                key={p.userId}
                participant={p}
                isSelf={isSelf}
                isVideoCall={Boolean(isVideoCall)}
                stream={stream}
                isSpeaking={Boolean(speakingUsers[p.userId])}
                speakerMuted={speakerMuted}
                audioOutputId={selectedAudioOutputId}
              />
            );
          })}
        </div>
      </main>

      {/* Controls */}
      <footer className="border-t border-white/10 bg-zinc-950/90 px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggleMute}
            className={`size-12 cursor-pointer rounded-full border ${
              isMuted
                ? "border-rose-500/50 bg-rose-500/20 text-rose-300 hover:bg-rose-500/30"
                : "border-white/15 bg-white/10 text-white hover:bg-white/20"
            }`}
            aria-label={isMuted ? "Unmute microphone" : "Mute microphone"}
            title={isMuted ? "Unmute" : "Mute"}
          >
            {isMuted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
          </Button>

          {isVideoCall && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onToggleCamera}
                className={`size-12 cursor-pointer rounded-full border ${
                  isCameraOff
                    ? "border-rose-500/50 bg-rose-500/20 text-rose-300 hover:bg-rose-500/30"
                    : "border-white/15 bg-white/10 text-white hover:bg-white/20"
                }`}
                aria-label={isCameraOff ? "Turn camera on" : "Turn camera off"}
                title={isCameraOff ? "Camera on" : "Camera off"}
              >
                {isCameraOff ? (
                  <VideoOff className="size-5" />
                ) : (
                  <Video className="size-5" />
                )}
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onSwitchCamera}
                disabled={isCameraOff || isSwitchingCamera}
                className="size-12 cursor-pointer rounded-full border border-white/15 bg-white/10 text-white hover:bg-white/20 disabled:opacity-50"
                aria-label="Switch camera"
                title="Switch front/back camera"
              >
                {isSwitchingCamera ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : (
                  <RefreshCw className="size-5" />
                )}
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onToggleIncomingVideo}
                className={`size-12 cursor-pointer rounded-full border ${
                  isIncomingVideoDisabled
                    ? "border-amber-500/50 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30"
                    : "border-white/15 bg-white/10 text-white hover:bg-white/20"
                }`}
                aria-label={
                  isIncomingVideoDisabled
                    ? "Enable incoming video"
                    : "Disable incoming video to save bandwidth"
                }
                title={
                  isIncomingVideoDisabled
                    ? "Enable incoming video"
                    : "Disable incoming video (save bandwidth)"
                }
              >
                {isIncomingVideoDisabled ? (
                  <EyeOff className="size-5" />
                ) : (
                  <Eye className="size-5" />
                )}
              </Button>
            </>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setSpeakerMuted((prev) => !prev)}
            className={`size-12 cursor-pointer rounded-full border ${
              speakerMuted
                ? "border-amber-500/50 bg-amber-500/20 text-amber-300"
                : "border-white/15 bg-white/10 text-white hover:bg-white/20"
            }`}
            aria-label={speakerMuted ? "Unmute speaker" : "Mute speaker"}
            title={speakerMuted ? "Unmute speaker" : "Mute speaker"}
          >
            {speakerMuted ? (
              <VolumeX className="size-5" />
            ) : (
              <Volume2 className="size-5" />
            )}
          </Button>

          {audioOutputDevices.length > 1 && (
            <select
              value={selectedAudioOutputId}
              onChange={(e) => onSelectAudioOutput(e.target.value)}
              aria-label="Audio output device"
              className="h-10 max-w-[160px] rounded-full border border-white/15 bg-zinc-900 px-3 text-xs text-white outline-none"
            >
              {audioOutputDevices.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || "Speaker"}
                </option>
              ))}
            </select>
          )}

          <Button
            type="button"
            variant="destructive"
            onClick={onLeave}
            className="h-12 cursor-pointer rounded-full px-5"
            aria-label="Leave call"
          >
            <PhoneOff className="mr-2 size-4" />
            Leave
          </Button>

          {isHost && participants.length > 1 && (
            <Button
              type="button"
              variant="outline"
              onClick={onEndForAll}
              className="h-12 cursor-pointer rounded-full border-rose-500/50 bg-rose-950/50 px-4 text-xs text-rose-200 hover:bg-rose-900/60"
            >
              End for all
            </Button>
          )}
        </div>
      </footer>
    </div>
  );
};

export default GroupCallOverlay;
