"use client";

import { useEffect, useRef, useState } from "react";
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type {
  CallParticipantProfile,
  CallRecord,
  CallUiState,
} from "@/types/chat";
import type { VideoQualityProfile } from "@/lib/webrtc/adaptiveQuality";

type CallOverlayProps = {
  callState: CallUiState;
  activeCall: CallRecord | null;
  remotePeer: CallParticipantProfile | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isCameraOff: boolean;
  isSwitchingCamera?: boolean;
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

const CallOverlay = ({
  callState,
  activeCall,
  remotePeer,
  localStream,
  remoteStream,
  isMuted,
  isCameraOff,
  isSwitchingCamera = false,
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

  // Compact floating view (only when user minimizes an active call)
  if (!isExpanded && (callState === "connected" || callState === "connecting")) {
    return (
      <div className="fixed right-3 bottom-3 left-3 z-50 overflow-hidden rounded-2xl border bg-background shadow-2xl sm:right-5 sm:bottom-5 sm:left-auto sm:w-72">
        <audio ref={remoteAudioRef} autoPlay playsInline />
        {isVideo ? (
          <div className="relative aspect-video bg-zinc-950">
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
          </div>
        ) : (
          <div className="flex items-center gap-3 p-3">
            <Avatar className="size-10 shrink-0">
              <AvatarImage
                src={remotePeer?.avatarUrl ?? undefined}
                alt={peerName}
              />
              <AvatarFallback>
                {peerName.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{peerName}</p>
              <p className="text-xs text-muted-foreground">{statusLabel}</p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t bg-muted/40 px-3 py-2">
          <span className="text-xs font-medium text-muted-foreground">
            {statusLabel}
          </span>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant={isMuted ? "destructive" : "ghost"}
              size="icon"
              className="size-8 cursor-pointer rounded-full"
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
              className="size-8 cursor-pointer rounded-full"
              onClick={() => setIsExpanded(true)}
              aria-label="Expand call"
            >
              <Maximize2 className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="icon"
              className="size-8 cursor-pointer rounded-full"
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-0 backdrop-blur-sm sm:p-4">
      <audio ref={remoteAudioRef} autoPlay playsInline />

      <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl sm:h-auto sm:max-h-[90dvh] sm:max-w-2xl sm:rounded-2xl sm:border sm:pt-0 sm:pb-0">
        {/* Top bar */}
        <div className="flex shrink-0 items-center justify-between border-b px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="gap-1">
              {isVideo ? (
                <Video className="size-3" />
              ) : (
                <Phone className="size-3" />
              )}
              {isVideo ? "Video Call" : "Audio Call"}
            </Badge>
            {isVideo && videoQuality && callState === "connected" && (
              <Badge
                variant={
                  videoQuality.level === "critical" ? "destructive" : "outline"
                }
                className="text-[10px]"
              >
                {videoQuality.level === "critical"
                  ? "Audio Only (Weak Network)"
                  : `${videoQuality.label} • ${videoQuality.fps}fps`}
              </Badge>
            )}
            <span className="text-xs font-medium text-muted-foreground">
              {statusLabel}
            </span>
          </div>

          {(callState === "connected" || callState === "connecting") && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 cursor-pointer rounded-full"
              onClick={() => setIsExpanded(false)}
              aria-label="Minimize call"
              title="Compact view"
            >
              <Minimize2 className="size-4" />
            </Button>
          )}
        </div>

        {/* Main call area */}
        {isVideo &&
        (callState === "connected" ||
          callState === "connecting" ||
          callState === "calling") ? (
          <div className="relative min-h-0 flex-1 bg-zinc-950 sm:aspect-video sm:flex-none">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="h-full w-full object-cover"
            />

            {callState !== "connected" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/50 px-4 text-center text-white">
                <Avatar className="size-20 border-2 border-white/20">
                  <AvatarImage
                    src={remotePeer?.avatarUrl ?? undefined}
                    alt={peerName}
                  />
                  <AvatarFallback className="text-lg text-foreground">
                    {peerName.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <p className="max-w-full truncate text-lg font-semibold">
                  {peerName}
                </p>
                <p className="text-sm text-white/80">{statusLabel}</p>
              </div>
            )}

            {localStream && (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className={`absolute right-3 bottom-3 h-28 w-20 rounded-xl border border-white/25 bg-zinc-900 object-cover shadow-lg sm:h-28 sm:w-40 ${
                  isCameraOff ? "opacity-30" : ""
                }`}
              />
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-10 sm:flex-none sm:py-12">
            <Avatar className="size-24">
              <AvatarImage
                src={remotePeer?.avatarUrl ?? undefined}
                alt={peerName}
              />
              <AvatarFallback className="text-2xl">
                {peerName.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="text-center">
              <h3 className="text-xl font-semibold">{peerName}</h3>
              {peerUsername && (
                <p className="text-sm text-muted-foreground">{peerUsername}</p>
              )}
              <p className="mt-2 text-sm font-medium text-emerald-600">
                {statusLabel}
              </p>
            </div>
          </div>
        )}

        {/* Inline error notice during active call */}
        {callError && (
          <div className="border-b bg-destructive/15 px-4 py-2 text-center text-xs text-destructive">
            {callError}
          </div>
        )}

        {/* Controls */}
        <div className="flex items-center justify-center gap-3 border-t bg-muted/30 px-5 py-4">
          {callState === "ringing" ? (
            <>
              <Button
                type="button"
                variant="destructive"
                className="cursor-pointer gap-2 rounded-full px-6"
                onClick={onReject}
              >
                <PhoneOff className="size-4" />
                Decline
              </Button>
              <Button
                type="button"
                className="cursor-pointer gap-2 rounded-full bg-emerald-600 px-6 text-white hover:bg-emerald-700"
                onClick={onAccept}
              >
                <Phone className="size-4" />
                Accept
              </Button>
            </>
          ) : callState === "ended" ? (
            <p className="text-sm text-muted-foreground">
              {endReason || "Call ended"}
            </p>
          ) : (
            <>
              <Button
                type="button"
                variant={isMuted ? "destructive" : "secondary"}
                size="icon"
                className="size-11 cursor-pointer rounded-full"
                onClick={onToggleMute}
                aria-label={isMuted ? "Unmute microphone" : "Mute microphone"}
                title={isMuted ? "Unmute" : "Mute"}
              >
                {isMuted ? (
                  <MicOff className="size-5" />
                ) : (
                  <Mic className="size-5" />
                )}
              </Button>

              {isVideo && (
                <>
                  <Button
                    type="button"
                    variant={isCameraOff ? "destructive" : "secondary"}
                    size="icon"
                    className="size-11 cursor-pointer rounded-full"
                    onClick={onToggleCamera}
                    aria-label={
                      isCameraOff ? "Turn camera on" : "Turn camera off"
                    }
                    title={isCameraOff ? "Turn camera on" : "Turn camera off"}
                  >
                    {isCameraOff ? (
                      <VideoOff className="size-5" />
                    ) : (
                      <Video className="size-5" />
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    className="size-11 cursor-pointer rounded-full"
                    disabled={isSwitchingCamera}
                    onClick={onSwitchCamera}
                    aria-label="Switch camera"
                    title="Switch front/rear camera"
                  >
                    <SwitchCamera
                      className={`size-5 ${isSwitchingCamera ? "animate-spin" : ""}`}
                    />
                  </Button>
                </>
              )}

              <Button
                type="button"
                variant="destructive"
                size="icon"
                className="size-11 cursor-pointer rounded-full"
                onClick={onEnd}
                aria-label="End call"
                title="End call"
              >
                <PhoneOff className="size-5" />
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default CallOverlay;
