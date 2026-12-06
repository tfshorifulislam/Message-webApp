"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Phone,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
  Wifi,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CallinkMark } from "@/components/brand/CallinkLogo";
import type {
  CallParticipantProfile,
  CallRecord,
  CallUiState,
} from "@/types/chat";
import type { VideoQualityProfile } from "@/lib/webrtc/adaptiveQuality";
import { cn } from "@/lib/utils";

type CallOverlayProps = {
  callState: CallUiState;
  activeCall: CallRecord | null;
  remotePeer: CallParticipantProfile | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isCameraOff: boolean;
  isSwitchingCamera?: boolean;
  isScreenSharing?: boolean;
  elapsedSeconds: number;
  endReason: string | null;
  callError?: string | null;
  peerDisconnected: boolean;
  videoQuality?: VideoQualityProfile;
  onAccept: () => void;
  onReject: () => void;
  onEnd: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onToggleScreenShare?: () => void;
};

function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

function ControlButton({
  label,
  active,
  danger,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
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
            : active
              ? "border-white/30 bg-white text-[#17232c] hover:bg-white/90"
              : "border-white/15 bg-white/10 text-white hover:bg-white/20"
        )}
      >
        {children}
      </Button>
      <span className="hidden text-[10px] font-medium text-white/60 sm:block">
        {label}
      </span>
    </div>
  );
}

const CallOverlay = ({
  callState,
  activeCall,
  remotePeer,
  localStream,
  remoteStream,
  isMuted,
  isCameraOff,
  isSwitchingCamera = false,
  isScreenSharing = false,
  elapsedSeconds,
  endReason,
  callError = null,
  peerDisconnected,
  videoQuality,
  onAccept,
  onReject,
  onEnd,
  onToggleMute,
  onToggleCamera,
  onSwitchCamera,
  onToggleScreenShare,
}: CallOverlayProps) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const isVideo = activeCall?.callType === "video";

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, callState, isExpanded]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, callState, isExpanded]);

  if (callState === "idle") {
    return null;
  }

  const peerName = remotePeer?.name || "Callink User";
  const peerUsername = remotePeer?.username ? `@${remotePeer.username}` : "";

  const statusLabel =
    callState === "calling"
      ? "Calling..."
      : callState === "ringing"
        ? `Incoming ${isVideo ? "video" : "audio"} call`
        : callState === "connecting"
          ? "Connecting..."
          : callState === "connected"
            ? peerDisconnected
              ? "Reconnecting..."
              : formatDuration(elapsedSeconds)
            : endReason || "Call ended";

  const isLive = callState === "connected" || callState === "connecting";

  // Compact floating view (only when the user minimizes an active call)
  if (!isExpanded && isLive) {
    return (
      <div className="fixed bottom-3 left-3 right-3 z-50 overflow-hidden rounded-2xl border border-white/10 bg-[#17232c] text-white shadow-2xl sm:bottom-5 sm:left-auto sm:right-5 sm:w-72">
        <audio ref={remoteAudioRef} autoPlay playsInline />
        {isVideo ? (
          <div className="relative aspect-video bg-black">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="h-full w-full object-cover"
            />
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="absolute bottom-2 right-2 h-16 w-24 rounded-lg border border-white/20 object-cover"
            />
            <div className="absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent p-2">
              <span className="size-2 rounded-full bg-primary" />
              <p className="truncate text-xs font-semibold">{peerName}</p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 p-3">
            <Avatar className="size-10 shrink-0">
              <AvatarImage
                src={remotePeer?.avatarUrl ?? undefined}
                alt={peerName}
              />
              <AvatarFallback className="bg-white/10 text-white">
                {peerName.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{peerName}</p>
              <p className="text-xs text-primary">{statusLabel}</p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-white/10 bg-black/30 px-3 py-2">
          <span className="text-xs font-medium text-white/60">
            {statusLabel}
          </span>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                "size-8 cursor-pointer rounded-full",
                isMuted
                  ? "bg-rose-500/20 text-rose-300 hover:bg-rose-500/30"
                  : "text-white hover:bg-white/10"
              )}
              onClick={onToggleMute}
              aria-label={isMuted ? "Unmute" : "Mute"}
            >
              {isMuted ? (
                <MicOff className="size-3.5" />
              ) : (
                <Mic className="size-3.5" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 cursor-pointer rounded-full text-white hover:bg-white/10"
              onClick={() => setIsExpanded(true)}
              aria-label="Expand call"
            >
              <Maximize2 className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="icon"
              className="size-8 cursor-pointer rounded-full bg-rose-500 text-white hover:bg-rose-600"
              onClick={onEnd}
              aria-label="End call"
            >
              <PhoneOff className="size-3.5" />
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-0 backdrop-blur-sm sm:p-4">
      <audio ref={remoteAudioRef} autoPlay playsInline />

      <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-[#0d161d] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white shadow-2xl sm:h-auto sm:max-h-[90dvh] sm:max-w-2xl sm:rounded-3xl sm:border sm:border-white/10 sm:pt-0 sm:pb-0">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 top-1/4 size-72 rounded-full bg-primary/10 blur-3xl"
        />

        {/* Top bar */}
        <div className="relative z-10 flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/10 px-2.5 py-1 text-[11px] font-semibold">
              {isVideo ? (
                <Video className="size-3.5 text-primary" />
              ) : (
                <Phone className="size-3.5 text-primary" />
              )}
              {isVideo ? "Video call" : "Audio call"}
            </span>
            {isVideo && videoQuality && callState === "connected" && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium",
                  videoQuality.level === "critical"
                    ? "bg-rose-500/20 text-rose-200"
                    : "bg-white/10 text-white/70"
                )}
              >
                <Wifi className="size-3" />
                {videoQuality.level === "critical"
                  ? "Weak network"
                  : `${videoQuality.label} · ${videoQuality.fps}fps`}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <span className="hidden text-xs font-medium text-white/60 sm:block">
              {callState === "connected" ? statusLabel : ""}
            </span>
            {isLive && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 cursor-pointer rounded-full text-white/70 hover:bg-white/10 hover:text-white"
                onClick={() => setIsExpanded(false)}
                aria-label="Minimize call"
                title="Compact view"
              >
                <Minimize2 className="size-4" />
              </Button>
            )}
          </div>
        </div>

        {/* Main call area */}
        {isVideo && (callState === "connected" || isLive) ? (
          <div className="relative min-h-0 flex-1 bg-black sm:aspect-video sm:flex-none">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="h-full w-full object-cover"
            />

            {callState !== "connected" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60 px-4 text-center">
                <Avatar className="size-20 border-2 border-white/20">
                  <AvatarImage
                    src={remotePeer?.avatarUrl ?? undefined}
                    alt={peerName}
                  />
                  <AvatarFallback className="bg-white/10 text-lg text-white">
                    {peerName.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <p className="max-w-full truncate text-lg font-semibold">
                  {peerName}
                </p>
                <p className="text-sm text-white/70">{statusLabel}</p>
              </div>
            )}

            {localStream && (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className={cn(
                  "absolute bottom-3 right-3 h-28 w-20 rounded-xl border border-white/25 bg-black object-cover shadow-lg sm:h-32 sm:w-44",
                  isCameraOff ? "opacity-30" : ""
                )}
              />
            )}

            <div className="absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent px-4 py-3">
              <Avatar className="size-7">
                <AvatarImage
                  src={remotePeer?.avatarUrl ?? undefined}
                  alt={peerName}
                />
                <AvatarFallback className="bg-white/10 text-[10px] text-white">
                  {peerName.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{peerName}</p>
                <p className="text-[11px] text-white/60">{statusLabel}</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 py-10 sm:flex-none sm:py-14">
            <div className="relative">
              {(callState === "calling" || callState === "ringing") && (
                <>
                  <span className="call-pulse-ring absolute inset-0 rounded-full border border-primary/50" />
                  <span
                    className="call-pulse-ring absolute inset-0 rounded-full border border-primary/30"
                    style={{ animationDelay: "800ms" }}
                  />
                </>
              )}
              <Avatar className="size-28 border-2 border-white/10 shadow-2xl sm:size-32">
                <AvatarImage
                  src={remotePeer?.avatarUrl ?? undefined}
                  alt={peerName}
                />
                <AvatarFallback className="bg-white/10 text-3xl text-white">
                  {peerName.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </div>

            <div className="text-center">
              <h3 className="text-2xl font-bold tracking-tight">{peerName}</h3>
              {peerUsername && (
                <p className="mt-0.5 text-sm text-white/50">{peerUsername}</p>
              )}
              <p
                className={cn(
                  "mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold",
                  callState === "connected"
                    ? "bg-primary/15 text-primary"
                    : "bg-white/10 text-white/80"
                )}
              >
                {callState === "connected" && (
                  <span className="size-1.5 rounded-full bg-primary" />
                )}
                {statusLabel}
              </p>
            </div>

            <div className="mt-1 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-white/30">
              <CallinkMark className="size-5 rounded-lg" />
              Secured by Callink
            </div>
          </div>
        )}

        {/* Inline error notice during active call */}
        {callError && (
          <div className="relative z-10 border-y border-rose-500/30 bg-rose-500/15 px-4 py-2 text-center text-xs text-rose-200">
            {callError}
          </div>
        )}

        {/* Controls */}
        <div className="relative z-10 border-t border-white/10 bg-white/[0.03] px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5">
          {callState === "ringing" ? (
            <div className="flex items-center justify-center gap-8">
              <div className="flex flex-col items-center gap-2">
                <Button
                  type="button"
                  onClick={onReject}
                  className="size-14 cursor-pointer rounded-full bg-rose-500 text-white shadow-lg hover:bg-rose-600"
                  aria-label="Decline call"
                >
                  <PhoneOff className="size-6" />
                </Button>
                <span className="text-xs font-medium text-white/60">
                  Decline
                </span>
              </div>
              <div className="flex flex-col items-center gap-2">
                <Button
                  type="button"
                  onClick={onAccept}
                  className="size-14 cursor-pointer rounded-full bg-primary text-primary-foreground shadow-lg hover:bg-primary/90"
                  aria-label="Accept call"
                >
                  <Phone className="size-6" />
                </Button>
                <span className="text-xs font-medium text-white/60">
                  Accept
                </span>
              </div>
            </div>
          ) : callState === "ended" ? (
            <p className="text-center text-sm text-white/60">
              {endReason || "Call ended"}
            </p>
          ) : (
            <div className="flex items-start justify-center gap-4 sm:gap-6">
              <ControlButton
                label={isMuted ? "Unmute" : "Mute"}
                active={isMuted}
                onClick={onToggleMute}
              >
                {isMuted ? (
                  <MicOff className="size-5" />
                ) : (
                  <Mic className="size-5" />
                )}
              </ControlButton>

              {isVideo && (
                <>
                  <ControlButton
                    label={isCameraOff ? "Camera on" : "Camera off"}
                    active={isCameraOff}
                    onClick={onToggleCamera}
                  >
                    {isCameraOff ? (
                      <VideoOff className="size-5" />
                    ) : (
                      <Video className="size-5" />
                    )}
                  </ControlButton>

                  <ControlButton
                    label="Switch camera"
                    disabled={isSwitchingCamera}
                    onClick={onSwitchCamera}
                  >
                    <SwitchCamera
                      className={cn(
                        "size-5",
                        isSwitchingCamera && "animate-spin"
                      )}
                    />
                  </ControlButton>

                  {onToggleScreenShare && (
                    <ControlButton
                      label={isScreenSharing ? "Stop share" : "Share screen"}
                      active={isScreenSharing}
                      onClick={onToggleScreenShare}
                    >
                      <MonitorUp className="size-5" />
                    </ControlButton>
                  )}
                </>
              )}

              <ControlButton label="End call" danger onClick={onEnd}>
                <PhoneOff className="size-5" />
              </ControlButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CallOverlay;
