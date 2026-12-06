"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bluetooth,
  Check,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Phone,
  PhoneOff,
  PictureInPicture2,
  RectangleHorizontal,
  Smartphone,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  Wifi,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CallinkMark } from "@/components/brand/CallinkLogo";
import type {
  CallParticipantProfile,
  CallRecord,
  CallUiState,
} from "@/types/chat";
import type { AudioOutputDevice } from "@/hooks/useWebRTCCall";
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
  isRecipientRinging?: boolean;
  audioOutputDevices?: AudioOutputDevice[];
  activeAudioOutputId?: string;
  videoQuality?: VideoQualityProfile;
  onAccept: () => void;
  onReject: () => void;
  onEnd: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onToggleScreenShare?: () => void;
  onSelectAudioOutput?: (deviceId: string) => void;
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
  isRecipientRinging = false,
  audioOutputDevices = [],
  activeAudioOutputId = "",
  videoQuality,
  onAccept,
  onReject,
  onEnd,
  onToggleMute,
  onToggleCamera,
  onSwitchCamera,
  onToggleScreenShare,
  onSelectAudioOutput,
}: CallOverlayProps) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [fitMode, setFitMode] = useState<"auto" | "contain" | "cover">("auto");
  const [remoteAspect, setRemoteAspect] = useState<"landscape" | "portrait">(
    "landscape"
  );
  const [swapStreams, setSwapStreams] = useState(false);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const isVideo = activeCall?.callType === "video";

  useEffect(() => {
    const primaryStream = swapStreams ? remoteStream : localStream;
    const secondaryStream = swapStreams ? localStream : remoteStream;
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = primaryStream ?? null;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = secondaryStream ?? null;
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
  }, [localStream, remoteStream, callState, isExpanded, swapStreams]);

  useEffect(() => {
    const audioEl = remoteAudioRef.current as
      | (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> })
      | null;
    if (!audioEl || !activeAudioOutputId || typeof audioEl.setSinkId !== "function") {
      return;
    }
    void audioEl.setSinkId(activeAudioOutputId).catch(() => {});
  }, [activeAudioOutputId, callState, isExpanded]);

  const handleToggleBrowserPip = async () => {
    const videoEl = remoteVideoRef.current;
    if (
      !videoEl ||
      typeof document === "undefined" ||
      !document.pictureInPictureEnabled
    ) {
      setIsExpanded(false);
      return;
    }
    try {
      if (document.pictureInPictureElement === videoEl) {
        await document.exitPictureInPicture();
      } else {
        await videoEl.requestPictureInPicture();
      }
    } catch {
      setIsExpanded(false);
    }
  };

  const activeOutput = audioOutputDevices.find(
    (d) => d.deviceId === activeAudioOutputId
  );
  const OutputIcon =
    activeOutput?.kind === "bluetooth"
      ? Bluetooth
      : activeOutput?.kind === "earpiece"
        ? Smartphone
        : Volume2;

  if (callState === "idle") {
    return null;
  }

  const peerName = remotePeer?.name || "Callink User";
  const peerUsername = remotePeer?.username ? `@${remotePeer.username}` : "";

  const statusLabel =
    callState === "calling"
      ? isRecipientRinging
        ? "Ringing..."
        : "Calling..."
      : callState === "ringing"
        ? `Incoming ${isVideo ? "video" : "audio"} call`
        : callState === "connecting"
          ? "Connecting..."
          : callState === "connected"
            ? peerDisconnected
              ? "Reconnecting..."
              : elapsedSeconds > 0
                ? `Connected · ${formatDuration(elapsedSeconds)}`
                : "Connected"
            : endReason || "Call ended";

  const isLive = callState === "connected" || callState === "connecting";
  const resolvedObjectFit =
    fitMode === "contain"
      ? "object-contain"
      : fitMode === "cover"
        ? "object-cover"
        : remoteAspect === "portrait"
          ? "object-contain"
          : "object-cover";

  // Compact floating view (only when the user minimizes an active call)
  if (!isExpanded && isLive) {
    return (
      <div className="fixed bottom-3 left-3 right-3 z-50 overflow-hidden rounded-2xl border border-white/15 bg-[#101b22]/95 text-white shadow-2xl backdrop-blur-xl transition-all duration-300 sm:bottom-5 sm:left-auto sm:right-5 sm:w-80">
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
              className="absolute bottom-2 right-2 h-16 w-24 -scale-x-100 rounded-xl border border-white/25 bg-black object-cover shadow-md transition-all duration-300"
            />
            <div className="absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/75 to-transparent p-2.5">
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
            {isVideo && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={cn(
                  "size-8 cursor-pointer rounded-full",
                  isCameraOff
                    ? "bg-rose-500/20 text-rose-300 hover:bg-rose-500/30"
                    : "text-white hover:bg-white/10"
                )}
                onClick={onToggleCamera}
                aria-label={isCameraOff ? "Camera on" : "Camera off"}
              >
                {isCameraOff ? (
                  <VideoOff className="size-3.5" />
                ) : (
                  <Video className="size-3.5" />
                )}
              </Button>
            )}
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-0 backdrop-blur-md transition-all duration-300 sm:p-4 lg:p-6">
      <audio ref={remoteAudioRef} autoPlay playsInline />

      <div
        className={cn(
          "relative flex h-dvh w-full flex-col overflow-hidden bg-[#0a1218] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white shadow-2xl transition-all duration-300 sm:rounded-3xl sm:border sm:border-white/12 sm:pt-0 sm:pb-0",
          isVideo && (callState === "connected" || isLive)
            ? "sm:h-[90dvh] sm:w-[94vw] sm:max-w-6xl"
            : "sm:h-auto sm:max-h-[90dvh] sm:max-w-xl"
        )}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 top-1/4 size-80 rounded-full bg-primary/10 blur-3xl"
        />

        {/* Top bar */}
        <div
          className={cn(
            "z-20 flex shrink-0 items-center justify-between gap-2 px-4 py-3 sm:px-6",
            isVideo && (callState === "connected" || isLive)
              ? "absolute inset-x-0 top-0 bg-gradient-to-b from-black/75 via-black/35 to-transparent"
              : "relative border-b border-white/10"
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {isVideo && (callState === "connected" || isLive) ? (
              <div className="flex min-w-0 items-center gap-2.5 rounded-full border border-white/10 bg-black/40 px-3 py-1.5 backdrop-blur-md">
                <Avatar className="size-7 shrink-0">
                  <AvatarImage
                    src={remotePeer?.avatarUrl ?? undefined}
                    alt={peerName}
                  />
                  <AvatarFallback className="bg-white/15 text-[10px] text-white">
                    {peerName.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold sm:text-sm">
                    {peerName}
                  </p>
                  <p className="text-[10px] text-white/70">{statusLabel}</p>
                </div>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/10 px-2.5 py-1 text-[11px] font-semibold">
                {isVideo ? (
                  <Video className="size-3.5 text-primary" />
                ) : (
                  <Phone className="size-3.5 text-primary" />
                )}
                {isVideo ? "Video call" : "Audio call"}
              </span>
            )}
            {isVideo && videoQuality && callState === "connected" && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-medium backdrop-blur-md",
                  videoQuality.level === "critical"
                    ? "bg-rose-500/25 text-rose-200"
                    : "bg-black/40 text-white/80"
                )}
              >
                <Wifi className="size-3 text-primary" />
                {videoQuality.level === "critical"
                  ? "Weak network"
                  : `${videoQuality.label} · ${videoQuality.fps}fps`}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {isVideo && isLive && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 cursor-pointer rounded-full border border-white/10 bg-black/40 text-white/80 backdrop-blur-md hover:bg-white/15 hover:text-white"
                onClick={() =>
                  setFitMode((prev) =>
                    prev === "auto"
                      ? "cover"
                      : prev === "cover"
                        ? "contain"
                        : "auto"
                  )
                }
                aria-label="Toggle video fit"
                title={`Aspect fit: ${fitMode}`}
              >
                <RectangleHorizontal className="size-4" />
              </Button>
            )}
            {isVideo && isLive && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 cursor-pointer rounded-full border border-white/10 bg-black/40 text-white/80 backdrop-blur-md hover:bg-white/15 hover:text-white"
                onClick={() => void handleToggleBrowserPip()}
                aria-label="Picture in Picture"
                title="Picture-in-Picture"
              >
                <PictureInPicture2 className="size-4" />
              </Button>
            )}
            {isLive && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 cursor-pointer rounded-full border border-white/10 bg-black/40 text-white/80 backdrop-blur-md hover:bg-white/15 hover:text-white"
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
          <div className="relative min-h-0 flex-1 overflow-hidden bg-[#070d12]">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) {
                  setRemoteAspect(
                    v.videoHeight > v.videoWidth ? "portrait" : "landscape"
                  );
                }
              }}
              className={cn(
                "h-full w-full transition-all duration-300",
                resolvedObjectFit,
                swapStreams && !isScreenSharing ? "-scale-x-100" : ""
              )}
            />

            {callState !== "connected" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/65 px-4 text-center backdrop-blur-sm">
                <Avatar className="size-24 border-2 border-white/20 shadow-2xl">
                  <AvatarImage
                    src={remotePeer?.avatarUrl ?? undefined}
                    alt={peerName}
                  />
                  <AvatarFallback className="bg-white/10 text-xl text-white">
                    {peerName.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <p className="max-w-full truncate text-xl font-semibold">
                  {peerName}
                </p>
                <p className="text-sm text-white/70">{statusLabel}</p>
              </div>
            )}

            {/* Floating Local PiP Window (click to swap) */}
            {localStream && (
              <button
                type="button"
                onClick={() => setSwapStreams((prev) => !prev)}
                title="Tap to swap camera views"
                className={cn(
                  "group/pip absolute bottom-24 right-4 z-20 overflow-hidden rounded-2xl border-2 border-white/25 bg-[#101b22] shadow-2xl transition-all duration-300 hover:scale-[1.03] hover:border-primary/70 focus:outline-none sm:bottom-28 sm:right-6",
                  remoteAspect === "portrait"
                    ? "h-36 w-24 sm:h-44 sm:w-32"
                    : "h-28 w-20 sm:h-36 sm:w-56"
                )}
              >
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className={cn(
                    "h-full w-full object-cover transition-opacity duration-200",
                    !swapStreams && !isScreenSharing ? "-scale-x-100" : "",
                    isCameraOff && !swapStreams ? "opacity-0" : "opacity-100"
                  )}
                />
                {isCameraOff && !swapStreams && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-[#132029] text-white/70">
                    <VideoOff className="size-5" />
                    <span className="text-[10px] font-medium">Camera off</span>
                  </div>
                )}
                <span className="absolute bottom-1.5 left-2 rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-sm">
                  {swapStreams ? peerName : "You"}
                </span>
              </button>
            )}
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
        <div
          className={cn(
            "z-20 px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6",
            isVideo && (callState === "connected" || isLive)
              ? "absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-black/80 via-black/40 to-transparent pt-8"
              : "relative border-t border-white/10 bg-white/[0.03]"
          )}
        >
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

              {audioOutputDevices.length > 0 && onSelectAudioOutput && (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <div className="flex flex-col items-center gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-12 cursor-pointer rounded-full bg-white/12 text-white transition-all hover:scale-105 hover:bg-white/20 sm:size-13"
                          aria-label="Audio output"
                          title={activeOutput?.label || "Audio output"}
                        >
                          <OutputIcon className="size-5" />
                        </Button>
                        <span className="text-[11px] font-medium text-white/65">
                          {activeOutput?.kind === "bluetooth"
                            ? "Bluetooth"
                            : activeOutput?.kind === "earpiece"
                              ? "Earpiece"
                              : "Speaker"}
                        </span>
                      </div>
                    }
                  />
                  <DropdownMenuContent
                    side="top"
                    align="center"
                    sideOffset={8}
                    className="min-w-52"
                  >
                    <DropdownMenuLabel>Audio Output</DropdownMenuLabel>
                    {audioOutputDevices.map((device) => {
                      const DeviceIcon =
                        device.kind === "bluetooth"
                          ? Bluetooth
                          : device.kind === "earpiece"
                            ? Smartphone
                            : Volume2;
                      const isSelected =
                        device.deviceId === activeAudioOutputId;
                      return (
                        <DropdownMenuItem
                          key={device.deviceId}
                          onClick={() => onSelectAudioOutput(device.deviceId)}
                        >
                          <DeviceIcon className="size-4 shrink-0" />
                          <span className="min-w-0 flex-1 truncate">
                            {device.label}
                          </span>
                          {isSelected && (
                            <Check className="size-4 shrink-0 text-primary" />
                          )}
                        </DropdownMenuItem>
                      );
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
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
