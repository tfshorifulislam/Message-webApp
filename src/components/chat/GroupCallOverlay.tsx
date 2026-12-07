"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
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
import { CallinkMark } from "@/components/brand/CallinkLogo";
import type { GroupCallIncomingPayload } from "@/lib/socket";
import type { VideoQualityProfile } from "@/lib/webrtc/adaptiveQuality";
import type {
  ActiveGroupCallSummary,
  GroupCallParticipant,
  GroupCallUiState,
} from "@/types/chat";
import { getVoiceRingStyle } from "@/lib/webrtc/voiceActivity";
import { cn } from "@/lib/utils";
import { VoiceActivityBars } from "./VoiceActivityIndicator";

type GroupCallOverlayProps = {
  currentUserId: string;
  groupCallState: GroupCallUiState;
  activeGroupCall: ActiveGroupCallSummary | null;
  incomingGroupCall: GroupCallIncomingPayload | null;
  participants: GroupCallParticipant[];
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  speakingUsers: Record<string, boolean>;
  audioLevels?: Record<string, number>;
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
  audioLevel = 0,
  speakerMuted,
  audioOutputId,
}: {
  participant: GroupCallParticipant;
  isSelf: boolean;
  isVideoCall: boolean;
  stream: MediaStream | null;
  isSpeaking: boolean;
  audioLevel?: number;
  speakerMuted: boolean;
  audioOutputId: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPortrait, setIsPortrait] = useState(false);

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

  const effectiveLevel = participant.isMuted
    ? 0
    : audioLevel > 0.01
      ? audioLevel
      : isSpeaking
        ? 0.25
        : 0;
  const activeSpeaking = effectiveLevel > 0.01;

  return (
    <div
      style={hasVideo ? getVoiceRingStyle(effectiveLevel) : undefined}
      className={cn(
        "relative flex h-full w-full min-h-[160px] flex-col items-center justify-center overflow-hidden rounded-2xl border bg-[#0b1319] transition-[border-color,box-shadow] duration-150",
        activeSpeaking ? "border-emerald-400/80" : "border-white/10"
      )}
    >
      {!isSelf && <audio ref={audioRef} autoPlay playsInline />}

      {hasVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isSelf || speakerMuted}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth > 0 && v.videoHeight > 0) {
              setIsPortrait(v.videoHeight > v.videoWidth);
            }
          }}
          className={cn(
            "absolute inset-0 h-full w-full transition-all duration-300",
            isPortrait ? "object-contain" : "object-cover",
            isSelf ? "-scale-x-100" : ""
          )}
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-2">
          <div
            style={getVoiceRingStyle(effectiveLevel)}
            className="rounded-full transition-[box-shadow] duration-100 ease-out"
          >
            <Avatar className="size-16 sm:size-20">
              <AvatarImage
                src={participant.avatarUrl ?? undefined}
                alt={participant.name}
              />
              <AvatarFallback className="bg-white/10 text-lg text-white">
                {participant.name.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
          </div>
        </div>
      )}

      {/* Status & Name Bar */}
      <div className="absolute inset-x-2.5 bottom-2.5 flex items-center justify-between gap-2 rounded-lg bg-black/55 px-2.5 py-1.5 text-xs text-white backdrop-blur-sm">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-semibold">
            {participant.name} {isSelf ? "(You)" : ""}
          </span>
          {participant.connectionStatus !== "connected" && (
            <span className="shrink-0 rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] text-amber-200">
              {participant.connectionStatus}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {!participant.isMuted && <VoiceActivityBars level={effectiveLevel} />}
          {participant.isMuted ? (
            <MicOff className="size-3.5 text-rose-400" />
          ) : (
            <Mic
              className={cn(
                "size-3.5 transition-colors duration-150",
                activeSpeaking ? "text-emerald-400" : "text-white/80"
              )}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function GroupControl({
  label,
  active,
  muted,
  disabled,
  onClick,
  children,
  danger,
}: {
  label: string;
  active?: boolean;
  muted?: boolean;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        title={label}
        className={cn(
          "size-12 cursor-pointer rounded-full border text-white transition-colors",
          danger
            ? "border-rose-400/40 bg-rose-500 text-white hover:bg-rose-600"
            : active || muted
              ? "border-rose-400/40 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
              : "border-white/15 bg-white/10 text-white hover:bg-white/20"
        )}
      >
        {children}
      </Button>
      <span className="hidden max-w-[76px] truncate text-[10px] font-medium text-white/60 sm:block">
        {label}
      </span>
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
  audioLevels = {},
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
  const [spotlightUserId, setSpotlightUserId] = useState<string | null>(null);

  if (groupCallState === "idle") {
    return null;
  }

  // Incoming group call prompt
  if (groupCallState === "ringing" && incomingGroupCall) {
    const { summary, caller } = incomingGroupCall;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
        <div className="w-full max-w-sm overflow-hidden rounded-3xl border border-white/10 bg-[#17232c] text-center text-white shadow-2xl">
          <div className="relative px-6 pb-6 pt-8">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 left-1/2 size-48 -translate-x-1/2 rounded-full bg-primary/15 blur-3xl"
            />
            <div className="relative mx-auto mb-4 flex size-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
              {summary.callType === "video" ? (
                <Video className="size-7" />
              ) : (
                <Phone className="size-7" />
              )}
            </div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
              Incoming group {summary.callType === "video" ? "video" : "audio"}{" "}
              call
            </p>
            <h3 className="mt-1.5 text-lg font-bold">
              {summary.conversationName}
            </h3>
            <p className="mt-1 text-sm text-white/60">
              Started by {caller.name} · {summary.participantCount} in call
            </p>

            <div className="mt-7 flex items-center justify-center gap-8">
              <div className="flex flex-col items-center gap-2">
                <Button
                  type="button"
                  onClick={onDeclineIncoming}
                  className="size-14 cursor-pointer rounded-full bg-rose-500 text-white shadow-lg hover:bg-rose-600"
                  aria-label="Decline group call"
                >
                  <PhoneOff className="size-6" />
                </Button>
                <span className="text-xs text-white/60">Decline</span>
              </div>
              <div className="flex flex-col items-center gap-2">
                <Button
                  type="button"
                  onClick={() => onJoinIncoming(summary.callId)}
                  className="size-14 cursor-pointer rounded-full bg-primary text-primary-foreground shadow-lg hover:bg-primary/90"
                  aria-label="Join group call"
                >
                  <Phone className="size-6" />
                </Button>
                <span className="text-xs text-white/60">Join</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isVideoCall = activeGroupCall?.callType === "video";
  const isHost = activeGroupCall?.callerId === currentUserId;
  const selfParticipant = participants.find((p) => p.userId === currentUserId);
  const remoteParticipants = participants.filter(
    (p) => p.userId !== currentUserId
  );
  const isTwoPersonVideo =
    Boolean(isVideoCall) &&
    participants.length === 2 &&
    Boolean(selfParticipant) &&
    remoteParticipants.length === 1;
  const spotlighted = spotlightUserId
    ? participants.find((p) => p.userId === spotlightUserId) ?? null
    : null;
  const gridColsClass =
    participants.length <= 1
      ? "grid-cols-1 max-w-5xl"
      : participants.length === 2
        ? "grid-cols-1 md:grid-cols-2 max-w-6xl"
        : participants.length <= 4
          ? "grid-cols-1 sm:grid-cols-2 max-w-6xl"
          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-w-7xl";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0d161d] text-white">
      {/* Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <CallinkMark className="size-9 rounded-xl" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-base font-bold sm:text-lg">
                {activeGroupCall?.conversationName || "Group call"}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium">
                <Users className="size-3" />
                {participants.length}
              </span>
            </div>
            <p className="text-xs text-white/50">
              {groupCallState === "connecting"
                ? "Connecting..."
                : groupCallState === "ended"
                  ? endReason || "Call ended"
                  : `${isVideoCall ? "Video" : "Audio"} call · ${formatDuration(
                      elapsedSeconds
                    )}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isVideoCall && (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs",
                videoQuality.level === "critical"
                  ? "bg-rose-500/20 text-rose-200"
                  : "bg-white/10 text-white/70"
              )}
            >
              <Wifi className="size-3.5 text-primary" />
              {videoQuality.level === "critical"
                ? "Weak network"
                : videoQuality.label}
            </span>
          )}
        </div>
      </header>

      {callError && (
        <div className="mx-4 mt-3 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-center text-xs text-rose-200 sm:mx-6">
          {callError}
        </div>
      )}

      {/* Participant Stage / Grid */}
      <main className="custom-scrollbar relative flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-3 sm:p-5">
        {isTwoPersonVideo && selfParticipant && remoteParticipants[0] ? (
          <div className="relative h-full w-full max-w-6xl overflow-hidden rounded-3xl">
            <ParticipantTile
              participant={remoteParticipants[0]}
              isSelf={false}
              isVideoCall
              stream={remoteStreams[remoteParticipants[0].userId] ?? null}
              isSpeaking={Boolean(speakingUsers[remoteParticipants[0].userId])}
              audioLevel={audioLevels[remoteParticipants[0].userId] ?? 0}
              speakerMuted={speakerMuted}
              audioOutputId={selectedAudioOutputId}
            />
            <div className="absolute bottom-4 right-4 z-20 h-32 w-24 overflow-hidden rounded-2xl border-2 border-white/25 shadow-2xl transition-all duration-300 sm:h-40 sm:w-56">
              <ParticipantTile
                participant={selfParticipant}
                isSelf
                isVideoCall
                stream={localStream}
                isSpeaking={Boolean(speakingUsers[selfParticipant.userId])}
                audioLevel={audioLevels[selfParticipant.userId] ?? 0}
                speakerMuted={speakerMuted}
                audioOutputId={selectedAudioOutputId}
              />
            </div>
          </div>
        ) : spotlighted ? (
          <div className="flex h-full w-full max-w-7xl flex-col gap-3">
            <div
              onClick={() => setSpotlightUserId(null)}
              title="Click to return to grid"
              className="min-h-0 flex-1 cursor-pointer"
            >
              <ParticipantTile
                participant={spotlighted}
                isSelf={spotlighted.userId === currentUserId}
                isVideoCall={Boolean(isVideoCall)}
                stream={
                  spotlighted.userId === currentUserId
                    ? localStream
                    : remoteStreams[spotlighted.userId] ?? null
                }
                isSpeaking={Boolean(speakingUsers[spotlighted.userId])}
                audioLevel={audioLevels[spotlighted.userId] ?? 0}
                speakerMuted={speakerMuted}
                audioOutputId={selectedAudioOutputId}
              />
            </div>
            <div className="custom-scrollbar flex h-28 shrink-0 gap-2.5 overflow-x-auto pb-1 sm:h-32">
              {participants
                .filter((p) => p.userId !== spotlighted.userId)
                .map((p) => {
                  const isSelf = p.userId === currentUserId;
                  return (
                    <div
                      key={p.userId}
                      onClick={() => setSpotlightUserId(p.userId)}
                      className="w-44 shrink-0 cursor-pointer sm:w-52"
                    >
                      <ParticipantTile
                        participant={p}
                        isSelf={isSelf}
                        isVideoCall={Boolean(isVideoCall)}
                        stream={isSelf ? localStream : remoteStreams[p.userId] ?? null}
                        isSpeaking={Boolean(speakingUsers[p.userId])}
                        audioLevel={audioLevels[p.userId] ?? 0}
                        speakerMuted={speakerMuted}
                        audioOutputId={selectedAudioOutputId}
                      />
                    </div>
                  );
                })}
            </div>
          </div>
        ) : (
          <div
            className={cn(
              "grid h-full w-full auto-rows-fr gap-3 sm:gap-4",
              gridColsClass
            )}
          >
            {participants.map((p) => {
              const isSelf = p.userId === currentUserId;
              const stream = isSelf ? localStream : remoteStreams[p.userId] ?? null;
              return (
                <div
                  key={p.userId}
                  onClick={() => {
                    if (participants.length > 1) setSpotlightUserId(p.userId);
                  }}
                  className={cn(
                    "min-h-0 transition-all duration-300",
                    participants.length > 1 && "cursor-pointer"
                  )}
                >
                  <ParticipantTile
                    participant={p}
                    isSelf={isSelf}
                    isVideoCall={Boolean(isVideoCall)}
                    stream={stream}
                    isSpeaking={Boolean(speakingUsers[p.userId])}
                    audioLevel={audioLevels[p.userId] ?? 0}
                    speakerMuted={speakerMuted}
                    audioOutputId={selectedAudioOutputId}
                  />
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Controls */}
      <footer className="shrink-0 border-t border-white/10 bg-[#0d161d]/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto flex max-w-3xl flex-wrap items-start justify-center gap-3 sm:gap-5">
          <GroupControl
            label={isMuted ? "Unmute" : "Mute"}
            muted={isMuted}
            onClick={onToggleMute}
          >
            {isMuted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
          </GroupControl>

          {isVideoCall && (
            <>
              <GroupControl
                label={isCameraOff ? "Camera on" : "Camera off"}
                muted={isCameraOff}
                onClick={onToggleCamera}
              >
                {isCameraOff ? (
                  <VideoOff className="size-5" />
                ) : (
                  <Video className="size-5" />
                )}
              </GroupControl>

              <GroupControl
                label="Switch camera"
                disabled={isCameraOff || isSwitchingCamera}
                onClick={onSwitchCamera}
              >
                {isSwitchingCamera ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : (
                  <RefreshCw className="size-5" />
                )}
              </GroupControl>

              <GroupControl
                label={
                  isIncomingVideoDisabled ? "Show video" : "Hide video"
                }
                muted={isIncomingVideoDisabled}
                onClick={onToggleIncomingVideo}
              >
                {isIncomingVideoDisabled ? (
                  <EyeOff className="size-5" />
                ) : (
                  <Eye className="size-5" />
                )}
              </GroupControl>
            </>
          )}

          <GroupControl
            label={speakerMuted ? "Unmute speaker" : "Mute speaker"}
            muted={speakerMuted}
            onClick={() => setSpeakerMuted((prev) => !prev)}
          >
            {speakerMuted ? (
              <VolumeX className="size-5" />
            ) : (
              <Volume2 className="size-5" />
            )}
          </GroupControl>

          {audioOutputDevices.length > 1 && (
            <div className="flex flex-col items-center gap-1.5">
              <select
                value={selectedAudioOutputId}
                onChange={(e) => onSelectAudioOutput(e.target.value)}
                aria-label="Audio output device"
                className="h-12 max-w-[150px] cursor-pointer rounded-full border border-white/15 bg-white/10 px-3 text-xs text-white outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
              >
                {audioOutputDevices.map((device) => (
                  <option
                    key={device.deviceId}
                    value={device.deviceId}
                    className="bg-[#17232c]"
                  >
                    {device.label || "Speaker"}
                  </option>
                ))}
              </select>
              <span className="hidden text-[10px] font-medium text-white/60 sm:block">
                Speaker
              </span>
            </div>
          )}

          <GroupControl label="Leave" danger onClick={onLeave}>
            <PhoneOff className="size-5" />
          </GroupControl>

          {isHost && participants.length > 1 && (
            <Button
              type="button"
              variant="outline"
              onClick={onEndForAll}
              className="mt-1 h-9 cursor-pointer rounded-full border-rose-500/50 bg-rose-950/50 px-4 text-xs text-rose-200 hover:bg-rose-900/60"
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
