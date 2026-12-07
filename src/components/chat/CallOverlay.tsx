"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bluetooth,
  Check,
  Lock,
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
import type { CallMediaStatsSnapshot } from "@/lib/webrtc/callStats";
import { getVoiceRingStyle } from "@/lib/webrtc/voiceActivity";
import { cn } from "@/lib/utils";
import { VoiceActivityBars } from "./VoiceActivityIndicator";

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
  callStats?: CallMediaStatsSnapshot | null;
  localAudioLevel?: number;
  remoteAudioLevel?: number;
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
  active = false,
  danger = false,
  disabled = false,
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
    <div className="flex flex-col items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={disabled}
        onClick={onClick}
        aria-label={label}
        title={label}
        className={cn(
          "size-12 cursor-pointer rounded-full transition-all duration-150 hover:scale-105 active:scale-95 sm:size-13",
          danger
            ? "bg-rose-600 text-white shadow-lg shadow-rose-600/30 hover:bg-rose-500"
            : active
              ? "bg-white text-[#111b21] shadow-md hover:bg-white/90"
              : "bg-white/12 text-white hover:bg-white/20"
        )}
      >
        {children}
      </Button>
      <span className="text-[11px] font-medium text-white/75">{label}</span>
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
  callError,
  peerDisconnected,
  isRecipientRinging = false,
  audioOutputDevices = [],
  activeAudioOutputId = "",
  videoQuality,
  callStats,
  localAudioLevel = 0,
  remoteAudioLevel = 0,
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
  const [fitMode, setFitMode] = useState<"auto" | "cover" | "contain">("auto");
  const [remoteAspect, setRemoteAspect] = useState<"portrait" | "landscape">(
    "landscape"
  );
  const [swapStreams, setSwapStreams] = useState(false);

  // Draggable PiP offset (relative to bottom-right anchor)
  const [pipOffset, setPipOffset] = useState({ x: 0, y: 0 });
  const [isDraggingPip, setIsDraggingPip] = useState(false);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const videoStageRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const isVideo = activeCall?.callType === "video";

  useEffect(() => {
    if (callState === "idle") {
      setPipOffset({ x: 0, y: 0 });
      setIsExpanded(true);
      setSwapStreams(false);
    }
  }, [callState]);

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
    if (
      !audioEl ||
      !activeAudioOutputId ||
      typeof audioEl.setSinkId !== "function"
    ) {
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
        ? `Callink ${isVideo ? "video" : "audio"} call`
        : callState === "connecting"
          ? "Connecting..."
          : callState === "connected"
            ? peerDisconnected
              ? "Reconnecting..."
              : elapsedSeconds > 0
                ? formatDuration(elapsedSeconds)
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

  const activeOutput = audioOutputDevices.find(
    (d) => d.deviceId === activeAudioOutputId
  );
  const OutputIcon =
    activeOutput?.kind === "bluetooth"
      ? Bluetooth
      : activeOutput?.kind === "earpiece"
        ? Smartphone
        : Volume2;

  // Compact floating PiP widget (when minimized while navigating other chats)
  if (!isExpanded && isLive) {
    return (
      <div className="fixed bottom-3 left-3 right-3 z-50 overflow-hidden rounded-2xl border border-white/15 bg-[#111b21]/95 text-white shadow-2xl backdrop-blur-xl transition-all duration-300 sm:bottom-5 sm:left-auto sm:right-5 sm:w-80">
        <audio ref={remoteAudioRef} autoPlay playsInline />
        {isVideo ? (
          <div
            role="button"
            tabIndex={0}
            onClick={() => setIsExpanded(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") setIsExpanded(true);
            }}
            className="relative aspect-video cursor-pointer bg-black"
          >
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
              className={cn(
                "absolute bottom-2 right-2 h-16 w-24 -scale-x-100 rounded-xl border border-white/25 bg-[#0b141a] object-cover shadow-md transition-opacity",
                isCameraOff ? "opacity-0" : "opacity-100"
              )}
            />
            <div className="absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/80 to-transparent p-2.5">
              <span className="size-2 rounded-full bg-primary" />
              <p className="truncate text-xs font-semibold">{peerName}</p>
            </div>
          </div>
        ) : (
          <div
            role="button"
            tabIndex={0}
            onClick={() => setIsExpanded(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") setIsExpanded(true);
            }}
            className="flex cursor-pointer items-center gap-3 p-3"
          >
            <Avatar className="size-11 shrink-0 ring-1 ring-white/15">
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
              <p className="text-xs tabular-nums text-primary">{statusLabel}</p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-white/10 bg-[#0b141a]/80 px-3 py-2">
          <span className="text-xs font-medium tabular-nums text-white/75">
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
                  ? "bg-white text-[#111b21] hover:bg-white/90"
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
                    ? "bg-white text-[#111b21] hover:bg-white/90"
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
              className="size-8 cursor-pointer rounded-full bg-rose-600 text-white hover:bg-rose-500"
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
          "relative flex h-dvh w-full flex-col overflow-hidden bg-gradient-to-b from-[#0b141a] via-[#111b21] to-[#0b141a] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white shadow-2xl transition-all duration-300 sm:rounded-3xl sm:border sm:border-white/12 sm:pt-0 sm:pb-0",
          isVideo && (callState === "connected" || isLive)
            ? "sm:h-[90dvh] sm:w-[94vw] sm:max-w-5xl"
            : "sm:h-[640px] sm:max-h-[90dvh] sm:max-w-md"
        )}
      >
        {/* Top bar */}
        <div
          className={cn(
            "z-20 flex shrink-0 items-center justify-between gap-2 px-4 py-3 sm:px-5",
            isVideo && (callState === "connected" || isLive)
              ? "absolute inset-x-0 top-0 bg-gradient-to-b from-black/80 via-black/40 to-transparent pb-6"
              : "relative"
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            {isLive && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9 cursor-pointer rounded-full bg-white/10 text-white hover:bg-white/20"
                onClick={() => setIsExpanded(false)}
                aria-label="Minimize call"
                title="Minimize"
              >
                <Minimize2 className="size-4" />
              </Button>
            )}

            {isVideo && (callState === "connected" || isLive) ? (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold leading-tight sm:text-base">
                  {peerName}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs tabular-nums text-white/75">
                  <Lock className="size-3 text-primary" />
                  <span>{statusLabel}</span>
                  {callState === "connected" && (
                    <VoiceActivityBars level={remoteAudioLevel} />
                  )}
                </p>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/8 px-2.5 py-1 text-[11px] font-medium text-white/75">
                <Lock className="size-3 text-primary" />
                End-to-end encrypted
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {isVideo && (videoQuality || callStats) && callState === "connected" && (() => {
              const rxW = callStats?.inboundVideo.width ?? 0;
              const rxH = callStats?.inboundVideo.height ?? 0;
              const hasMeasuredRx = rxW > 0 && rxH > 0;
              const rxShortEdge = hasMeasuredRx ? Math.min(rxW, rxH) : 0;
              const rxFps = callStats?.inboundVideo.fps ?? 0;
              const badgeText = hasMeasuredRx
                ? `${rxShortEdge}p${rxFps > 0 ? ` · ${rxFps}fps` : ""}`
                : videoQuality?.level === "critical"
                  ? "Weak"
                  : videoQuality
                    ? `${videoQuality.label} · ${videoQuality.fps}fps`
                    : "HD";
              const statsTooltip = callStats
                ? `Rx: ${rxW}x${rxH} @ ${rxFps}fps (${callStats.inboundVideo.bitrateKbps} kbps ${callStats.inboundVideo.codec ?? ""}) | Tx: ${callStats.outboundVideo.width}x${callStats.outboundVideo.height} (${callStats.outboundVideo.bitrateKbps} kbps) | Audio: ${callStats.audio.inboundBitrateKbps} kbps ${callStats.audio.codec ?? "OPUS"} | RTT: ${callStats.rttMs}ms | Loss: ${callStats.inboundVideo.packetLossPct}%`
                : undefined;

              return (
                <span
                  title={statsTooltip}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-medium backdrop-blur-md",
                    videoQuality?.level === "critical"
                      ? "bg-rose-500/25 text-rose-200"
                      : "bg-black/45 text-white/85"
                  )}
                >
                  <Wifi className="size-3 text-primary" />
                  {badgeText}
                </span>
              );
            })()}
            {isVideo && isLive && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 cursor-pointer rounded-full bg-white/10 text-white/85 backdrop-blur-md hover:bg-white/20 hover:text-white"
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
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 cursor-pointer rounded-full bg-white/10 text-white/85 backdrop-blur-md hover:bg-white/20 hover:text-white"
                  onClick={() => void handleToggleBrowserPip()}
                  aria-label="Picture in Picture"
                  title="Picture-in-Picture"
                >
                  <PictureInPicture2 className="size-4" />
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Main call area */}
        {isVideo && (callState === "connected" || isLive) ? (
          <div
            ref={videoStageRef}
            className="relative min-h-0 flex-1 overflow-hidden bg-[#0b141a]"
          >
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

            {(callState !== "connected" || !remoteStream) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0b141a]/80 px-4 text-center backdrop-blur-sm">
                <Avatar
                  className="size-28 rounded-full border-2 border-white/20 shadow-2xl transition-[box-shadow] duration-100 ease-out"
                  style={getVoiceRingStyle(remoteAudioLevel)}
                >
                  <AvatarImage
                    src={remotePeer?.avatarUrl ?? undefined}
                    alt={peerName}
                  />
                  <AvatarFallback className="bg-white/10 text-2xl text-white">
                    {peerName.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <p className="max-w-full truncate text-xl font-semibold">
                  {peerName}
                </p>
                <div className="flex items-center gap-2 text-sm text-white/75">
                  <span>{statusLabel}</span>
                  {callState === "connected" && (
                    <VoiceActivityBars level={remoteAudioLevel} />
                  )}
                </div>
              </div>
            )}

            {/* Draggable Local PiP Window (tap to swap, drag to reposition) */}
            {localStream && (
              <div
                role="button"
                tabIndex={0}
                aria-label="Local camera preview"
                title="Drag to move · Tap to swap views"
                style={{
                  transform: `translate3d(${pipOffset.x}px, ${pipOffset.y}px, 0)`,
                  ...(getVoiceRingStyle(
                    swapStreams ? remoteAudioLevel : localAudioLevel
                  ) ?? {}),
                }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setIsDraggingPip(true);
                  dragStateRef.current = {
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: pipOffset.x,
                    origY: pipOffset.y,
                    moved: false,
                  };
                }}
                onPointerMove={(e) => {
                  const ds = dragStateRef.current;
                  if (!ds) return;
                  const dx = e.clientX - ds.startX;
                  const dy = e.clientY - ds.startY;
                  if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
                    ds.moved = true;
                  }
                  const stage = videoStageRef.current;
                  const maxLeft = stage ? -(stage.clientWidth - 150) : -240;
                  const maxUp = stage ? -(stage.clientHeight - 240) : -320;
                  setPipOffset({
                    x: Math.max(maxLeft, Math.min(12, ds.origX + dx)),
                    y: Math.max(maxUp, Math.min(20, ds.origY + dy)),
                  });
                }}
                onPointerUp={(e) => {
                  const ds = dragStateRef.current;
                  dragStateRef.current = null;
                  setIsDraggingPip(false);
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  if (ds && !ds.moved) {
                    setSwapStreams((prev) => !prev);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    setSwapStreams((prev) => !prev);
                  }
                }}
                className={cn(
                  "absolute bottom-28 right-4 z-20 cursor-grab touch-none overflow-hidden rounded-2xl border-2 border-white/25 bg-[#111b21] shadow-2xl active:cursor-grabbing sm:bottom-32 sm:right-6",
                  !isDraggingPip && "transition-transform duration-200",
                  remoteAspect === "portrait"
                    ? "h-36 w-24 sm:h-44 sm:w-32"
                    : "h-28 w-20 sm:h-36 sm:w-52"
                )}
              >
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className={cn(
                    "pointer-events-none h-full w-full object-cover transition-opacity duration-200",
                    !swapStreams && !isScreenSharing ? "-scale-x-100" : "",
                    isCameraOff && !swapStreams ? "opacity-0" : "opacity-100"
                  )}
                />
                {isCameraOff && !swapStreams && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-[#182229] text-white/70">
                    <VideoOff className="size-5" />
                    <span className="text-[10px] font-medium">Camera off</span>
                  </div>
                )}
                <span className="pointer-events-none absolute bottom-1.5 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-sm">
                  {swapStreams ? peerName : "You"}
                  <VoiceActivityBars
                    level={swapStreams ? remoteAudioLevel : localAudioLevel}
                    className="h-3"
                  />
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-5 px-6 py-8">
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
              <Avatar
                className="size-32 rounded-full border-2 border-white/15 shadow-2xl transition-[box-shadow] duration-100 ease-out sm:size-36"
                style={
                  callState === "connected"
                    ? getVoiceRingStyle(remoteAudioLevel)
                    : undefined
                }
              >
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
              <h3 className="text-2xl font-semibold tracking-tight text-white">
                {peerName}
              </h3>
              {peerUsername && (
                <p className="mt-0.5 text-xs text-white/50">{peerUsername}</p>
              )}
              <p
                className={cn(
                  "mt-2.5 inline-flex items-center justify-center gap-2 text-sm font-medium tabular-nums",
                  callState === "connected" ? "text-primary" : "text-white/75"
                )}
              >
                <span>{statusLabel}</span>
                {callState === "connected" && (
                  <VoiceActivityBars level={remoteAudioLevel} />
                )}
              </p>
            </div>

            <div className="mt-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-white/35">
              <CallinkMark className="size-4 rounded-md" />
              Callink
            </div>
          </div>
        )}

        {/* Inline error notice during active call */}
        {callError && (
          <div className="relative z-20 border-y border-rose-500/30 bg-rose-500/15 px-4 py-2 text-center text-xs text-rose-200">
            {callError}
          </div>
        )}

        {/* Bottom Floating Controls */}
        <div
          className={cn(
            "z-20 flex justify-center px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:px-6",
            isVideo && (callState === "connected" || isLive)
              ? "pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent pt-10"
              : "relative"
          )}
        >
          {callState === "ringing" ? (
            <div className="pointer-events-auto flex items-center justify-center gap-12 pb-2">
              <div className="flex flex-col items-center gap-2">
                <Button
                  type="button"
                  onClick={onReject}
                  className="size-16 cursor-pointer rounded-full bg-rose-600 text-white shadow-xl shadow-rose-600/30 transition-transform hover:scale-105 hover:bg-rose-500 active:scale-95"
                  aria-label="Decline call"
                >
                  <PhoneOff className="size-6" />
                </Button>
                <span className="text-xs font-medium text-white/75">
                  Decline
                </span>
              </div>
              <div className="flex flex-col items-center gap-2">
                <Button
                  type="button"
                  onClick={onAccept}
                  className="size-16 cursor-pointer rounded-full bg-primary text-primary-foreground shadow-xl shadow-primary/30 transition-transform hover:scale-105 hover:bg-primary/90 active:scale-95"
                  aria-label="Accept call"
                >
                  {isVideo ? (
                    <Video className="size-6" />
                  ) : (
                    <Phone className="size-6" />
                  )}
                </Button>
                <span className="text-xs font-medium text-white/75">
                  Accept
                </span>
              </div>
            </div>
          ) : callState === "ended" ? (
            <p className="pb-2 text-center text-sm text-white/70">
              {endReason || "Call ended"}
            </p>
          ) : (
            <div className="pointer-events-auto flex flex-wrap items-start justify-center gap-3 rounded-3xl border border-white/10 bg-[#1f2c34]/90 px-4 py-3 shadow-2xl backdrop-blur-xl sm:gap-5 sm:px-6">
              {isVideo && (
                <>
                  <ControlButton
                    label="Flip"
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

                  <ControlButton
                    label={isCameraOff ? "Camera off" : "Camera"}
                    active={isCameraOff}
                    onClick={onToggleCamera}
                  >
                    {isCameraOff ? (
                      <VideoOff className="size-5" />
                    ) : (
                      <Video className="size-5" />
                    )}
                  </ControlButton>
                </>
              )}

              {audioOutputDevices.length > 0 && onSelectAudioOutput && (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <div className="flex flex-col items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-12 cursor-pointer rounded-full bg-white/12 text-white transition-all duration-150 hover:scale-105 hover:bg-white/20 sm:size-13"
                          aria-label="Audio output"
                          title={activeOutput?.label || "Audio output"}
                        >
                          <OutputIcon className="size-5" />
                        </Button>
                        <span className="text-[11px] font-medium text-white/75">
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

              {isVideo && onToggleScreenShare && (
                <ControlButton
                  label={isScreenSharing ? "Stop" : "Share"}
                  active={isScreenSharing}
                  onClick={onToggleScreenShare}
                >
                  <MonitorUp className="size-5" />
                </ControlButton>
              )}

              <ControlButton label="End" danger onClick={onEnd}>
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
