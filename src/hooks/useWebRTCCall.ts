"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ConnectionQuality,
  ConnectionState,
  ExternalE2EEKeyProvider,
  isE2EESupported,
  LocalVideoTrack,
  Participant,
  RemoteTrackPublication,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
} from "livekit-client";
import { getActiveCall } from "@/lib/api";
import {
  emitCallAccept,
  emitCallCancel,
  emitCallConnected,
  emitCallEnd,
  emitCallInitiate,
  emitCallReject,
  emitCallRinging,
  getSocket,
  SOCKET_EVENTS,
  type CallIncomingPayload,
  type CallParticipantDisconnectedPayload,
  type CallStateEventPayload,
} from "@/lib/socket";
import type {
  CallParticipantProfile,
  CallRecord,
  CallType,
  CallUiState,
} from "@/types/chat";
import {
  getProfileByLevel,
  type VideoQualityProfile,
} from "@/lib/webrtc/adaptiveQuality";
import {
  applyPreferredRemoteVideoQuality,
  buildLiveKitRoomOptions,
  HD_AUDIO_CAPTURE_CONSTRAINTS,
  HD_VIDEO_CAPTURE_CONSTRAINTS,
} from "@/lib/webrtc/livekitConfig";
import {
  collectRoomMediaStats,
  type CallMediaStatsSnapshot,
} from "@/lib/webrtc/callStats";
import { normalizeAudioLevel } from "@/lib/webrtc/voiceActivity";
import { ringtoneController } from "@/lib/webrtc/ringtone";
import { resolveDirectRingtoneMode } from "@/lib/conversationMute";

export type AudioOutputDevice = {
  deviceId: string;
  label: string;
  kind: "speaker" | "earpiece" | "bluetooth" | "other";
};

function classifyAudioOutput(label: string): AudioOutputDevice["kind"] {
  if (/bluetooth|airpods|buds|headset|wh-|wf-/i.test(label)) return "bluetooth";
  if (/earpiece|handset|receiver|phone/i.test(label)) return "earpiece";
  if (/speaker|built-in|default|communications/i.test(label)) return "speaker";
  return "other";
}

type UseWebRTCCallOptions = {
  currentUserId: string | null;
  onCallRecordFinalized?: (call: CallRecord) => void;
  mutedConversationIds?: ReadonlySet<string>;
};

function qualityToProfile(quality: ConnectionQuality): VideoQualityProfile {
  switch (quality) {
    case ConnectionQuality.Excellent:
      return getProfileByLevel("excellent");
    case ConnectionQuality.Good:
      return getProfileByLevel("very_good");
    case ConnectionQuality.Poor:
      return getProfileByLevel("medium");
    case ConnectionQuality.Lost:
      return getProfileByLevel("weak");
    default:
      return getProfileByLevel("very_good");
  }
}

export function useWebRTCCall({
  currentUserId,
  onCallRecordFinalized,
  mutedConversationIds,
}: UseWebRTCCallOptions) {
  const [callState, setCallState] = useState<CallUiState>("idle");
  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);
  const [remotePeer, setRemotePeer] = useState<CallParticipantProfile | null>(
    null
  );
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [isSwitchingCamera, setIsSwitchingCamera] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);
  const [endReason, setEndReason] = useState<string | null>(null);
  const [peerDisconnected, setPeerDisconnected] = useState(false);
  const [isRecipientRinging, setIsRecipientRinging] = useState(false);
  const [audioOutputDevices, setAudioOutputDevices] = useState<
    AudioOutputDevice[]
  >([]);
  const [activeAudioOutputId, setActiveAudioOutputId] = useState<string>("");
  const [videoQuality, setVideoQuality] = useState<VideoQualityProfile>(() =>
    getProfileByLevel("excellent")
  );
  const [callStats, setCallStats] = useState<CallMediaStatsSnapshot | null>(
    null
  );
  const [localAudioLevel, setLocalAudioLevel] = useState(0);
  const [remoteAudioLevel, setRemoteAudioLevel] = useState(0);

  const roomRef = useRef<Room | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef<CallRecord | null>(null);
  const callStateRef = useRef<CallUiState>("idle");
  const isMutedRef = useRef(false);
  const isCameraOffRef = useRef(false);
  const isSwitchingCameraRef = useRef(false);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioLevelTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const statsTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastStatsRef = useRef<CallMediaStatsSnapshot | null>(null);
  const endedResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCallRecordFinalizedRef = useRef(onCallRecordFinalized);

  useEffect(() => {
    onCallRecordFinalizedRef.current = onCallRecordFinalized;
  }, [onCallRecordFinalized]);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isCameraOffRef.current = isCameraOff;
  }, [isCameraOff]);

  const clearTimers = useCallback(() => {
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
    if (audioLevelTimerRef.current) {
      clearInterval(audioLevelTimerRef.current);
      audioLevelTimerRef.current = null;
    }
    if (statsTimerRef.current) {
      clearInterval(statsTimerRef.current);
      statsTimerRef.current = null;
    }
    if (endedResetTimerRef.current) {
      clearTimeout(endedResetTimerRef.current);
      endedResetTimerRef.current = null;
    }
  }, []);

  const startDurationTimer = useCallback(() => {
    if (durationTimerRef.current) return;
    setElapsedSeconds(0);
    durationTimerRef.current = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
  }, []);

  const stopPreviewStream = useCallback(() => {
    if (previewStreamRef.current) {
      for (const track of previewStreamRef.current.getTracks()) {
        track.stop();
      }
      previewStreamRef.current = null;
    }
  }, []);

  const refreshAudioOutputDevices = useCallback(async () => {
    try {
      const devices = await Room.getLocalDevices("audiooutput", false);
      const mapped: AudioOutputDevice[] = devices
        .filter((d) => Boolean(d.deviceId))
        .map((d, idx) => {
          const label = d.label?.trim() || `Audio output ${idx + 1}`;
          return {
            deviceId: d.deviceId,
            label,
            kind: classifyAudioOutput(label),
          };
        });
      setAudioOutputDevices(mapped);
      setActiveAudioOutputId((prev) => {
        if (prev && mapped.some((d) => d.deviceId === prev)) return prev;
        return mapped[0]?.deviceId ?? "";
      });
    } catch {
      // Browser does not expose audiooutput enumeration (e.g. iOS Safari)
    }
  }, []);

  const selectAudioOutput = useCallback(async (deviceId: string) => {
    if (!deviceId) return;
    setActiveAudioOutputId(deviceId);
    const room = roomRef.current;
    if (room) {
      try {
        await room.switchActiveDevice("audiooutput", deviceId);
      } catch {
        // Fallback handled via HTMLMediaElement.setSinkId in CallOverlay
      }
    }
  }, []);

  const syncFromRoom = useCallback((room: Room) => {
    const localTracks: MediaStreamTrack[] = [];
    for (const pub of room.localParticipant.trackPublications.values()) {
      if (pub.track?.mediaStreamTrack) {
        localTracks.push(pub.track.mediaStreamTrack);
      }
    }
    setLocalStream((prev) => {
      if (localTracks.length === 0) return null;
      const prevIds = prev?.getTracks().map((t) => t.id).join(",") ?? "";
      const nextIds = localTracks.map((t) => t.id).join(",");
      return prevIds === nextIds ? prev : new MediaStream(localTracks);
    });

    const remoteTracks: MediaStreamTrack[] = [];
    for (const rp of room.remoteParticipants.values()) {
      for (const pub of rp.trackPublications.values()) {
        if (pub.isSubscribed && pub.track?.mediaStreamTrack) {
          remoteTracks.push(pub.track.mediaStreamTrack);
          if (pub instanceof RemoteTrackPublication) {
            applyPreferredRemoteVideoQuality(pub, 1);
          }
        }
      }
    }
    setRemoteStream((prev) => {
      if (remoteTracks.length === 0) return null;
      const prevIds = prev?.getTracks().map((t) => t.id).join(",") ?? "";
      const nextIds = remoteTracks.map((t) => t.id).join(",");
      return prevIds === nextIds ? prev : new MediaStream(remoteTracks);
    });
    setPeerDisconnected(room.state === ConnectionState.Reconnecting);
  }, []);

  const disconnectRoom = useCallback(async () => {
    const room = roomRef.current;
    roomRef.current = null;
    if (room) {
      room.removeAllListeners();
      try {
        await room.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
  }, []);

  const cleanupMediaAndRoom = useCallback(() => {
    stopPreviewStream();
    void disconnectRoom();
    setLocalStream(null);
    setRemoteStream(null);
    setVideoQuality(getProfileByLevel("excellent"));
    setCallStats(null);
    lastStatsRef.current = null;
    setIsMuted(false);
    setIsCameraOff(false);
    setIsSwitchingCamera(false);
    setIsScreenSharing(false);
    isSwitchingCameraRef.current = false;
    setPeerDisconnected(false);
    setLocalAudioLevel(0);
    setRemoteAudioLevel(0);
  }, [disconnectRoom, stopPreviewStream]);

  const scheduleResetToIdle = useCallback(() => {
    if (endedResetTimerRef.current) {
      clearTimeout(endedResetTimerRef.current);
    }
    endedResetTimerRef.current = setTimeout(() => {
      setCallState("idle");
      setActiveCall(null);
      setRemotePeer(null);
      setElapsedSeconds(0);
      setEndReason(null);
      setCallError(null);
    }, 2200);
  }, []);

  const finishCallUi = useCallback(
    (reason: string, finalizedCall?: CallRecord) => {
      ringtoneController.setSourceState("direct", "none");
      clearTimers();
      cleanupMediaAndRoom();
      setEndReason(reason);
      setCallState("ended");
      setIsRecipientRinging(false);
      if (finalizedCall) {
        onCallRecordFinalizedRef.current?.(finalizedCall);
      }
      scheduleResetToIdle();
    },
    [cleanupMediaAndRoom, clearTimers, scheduleResetToIdle]
  );

  const connectToDirectLiveKitRoom = useCallback(
    async (input: {
      call: CallRecord;
      livekitUrl: string;
      token: string;
      cameraFacing: "user" | "environment";
    }) => {
      const cleanUrl = input.livekitUrl?.trim();
      const cleanToken = input.token?.trim();
      if (
        !cleanUrl ||
        (!cleanUrl.startsWith("wss://") && !cleanUrl.startsWith("ws://"))
      ) {
        throw new Error("Invalid LiveKit server URL received from backend");
      }
      if (!cleanToken || cleanToken.split(".").length !== 3) {
        throw new Error("Invalid LiveKit access token received from backend");
      }

      // Release pre-call preview tracks before LiveKit acquires camera/mic
      stopPreviewStream();
      await disconnectRoom();

      let e2eeOptions:
        | { keyProvider: ExternalE2EEKeyProvider; worker: Worker }
        | undefined;
      if (typeof window !== "undefined" && isE2EESupported()) {
        try {
          const keyProvider = new ExternalE2EEKeyProvider();
          const worker = new Worker(
            new URL("livekit-client/e2ee-worker", import.meta.url)
          );
          await keyProvider.setKey(input.call.id);
          e2eeOptions = { keyProvider, worker };
        } catch {
          e2eeOptions = undefined;
        }
      }

      const room = new Room(
        buildLiveKitRoomOptions({
          cameraFacing: input.cameraFacing,
          isGroup: false,
          e2eeOptions,
        })
      );

      roomRef.current = room;
      const handleSync = () => syncFromRoom(room);

      const syncAudioLevels = () => {
        const lp = room.localParticipant;
        const nextLocal = normalizeAudioLevel(
          lp.audioLevel,
          lp.isSpeaking,
          isMutedRef.current || !lp.isMicrophoneEnabled
        );
        let nextRemote = 0;
        for (const rp of room.remoteParticipants.values()) {
          const level = normalizeAudioLevel(
            rp.audioLevel,
            rp.isSpeaking,
            !rp.isMicrophoneEnabled
          );
          if (level > nextRemote) nextRemote = level;
        }
        setLocalAudioLevel((prev) =>
          (prev === 0) !== (nextLocal === 0) || Math.abs(prev - nextLocal) >= 0.025
            ? nextLocal
            : prev
        );
        setRemoteAudioLevel((prev) =>
          (prev === 0) !== (nextRemote === 0) || Math.abs(prev - nextRemote) >= 0.025
            ? nextRemote
            : prev
        );
      };

      room.on(RoomEvent.Connected, () => {
        setPeerDisconnected(false);
        setCallState("connected");
        startDurationTimer();
        emitCallConnected(input.call.id);
        handleSync();
        if (audioLevelTimerRef.current) {
          clearInterval(audioLevelTimerRef.current);
        }
        audioLevelTimerRef.current = setInterval(syncAudioLevels, 80);

        if (statsTimerRef.current) {
          clearInterval(statsTimerRef.current);
        }
        statsTimerRef.current = setInterval(() => {
          void collectRoomMediaStats(room, lastStatsRef.current).then(
            (snap) => {
              if (!snap) return;
              lastStatsRef.current = snap;
              setCallStats(snap);
            }
          );
        }, 2000);
      });

      room.on(RoomEvent.ActiveSpeakersChanged, syncAudioLevels);

      room.on(RoomEvent.ParticipantConnected, handleSync);
      room.on(RoomEvent.ParticipantDisconnected, () => {
        setPeerDisconnected(true);
        handleSync();
      });
      room.on(RoomEvent.TrackSubscribed, (_track, publication) => {
        if (publication instanceof RemoteTrackPublication) {
          applyPreferredRemoteVideoQuality(publication, 1);
        }
        handleSync();
      });
      room.on(RoomEvent.TrackUnsubscribed, handleSync);
      room.on(RoomEvent.TrackMuted, handleSync);
      room.on(RoomEvent.TrackUnmuted, handleSync);
      room.on(RoomEvent.LocalTrackPublished, handleSync);
      room.on(RoomEvent.LocalTrackUnpublished, handleSync);
      room.on(RoomEvent.MediaDevicesChanged, () => {
        void refreshAudioOutputDevices();
      });

      room.on(
        RoomEvent.ConnectionQualityChanged,
        (quality: ConnectionQuality, participant: Participant) => {
          if (participant.identity !== room.localParticipant.identity) return;
          setVideoQuality(qualityToProfile(quality));
        }
      );

      room.on(RoomEvent.Reconnecting, () => {
        setPeerDisconnected(true);
      });

      room.on(RoomEvent.Reconnected, () => {
        setPeerDisconnected(false);
        setCallState("connected");
        handleSync();
      });

      room.on(RoomEvent.Disconnected, () => {
        if (
          callStateRef.current !== "ended" &&
          callStateRef.current !== "idle"
        ) {
          const current = activeCallRef.current;
          if (current) {
            emitCallEnd(current.id, "completed");
          }
          finishCallUi("Call ended");
        }
      });

      await room.connect(cleanUrl, cleanToken);

      setPeerDisconnected(false);
      setCallState("connected");
      startDurationTimer();
      emitCallConnected(input.call.id);
      syncFromRoom(room);

      // Publish microphone & camera without blocking the "Connected" transition
      try {
        await room.localParticipant.setMicrophoneEnabled(!isMutedRef.current);
      } catch (micErr) {
        setIsMuted(true);
        setCallError(
          micErr instanceof Error
            ? `Microphone unavailable (${micErr.message}).`
            : "Microphone permission denied."
        );
      }

      if (input.call.callType === "video" && !isCameraOffRef.current) {
        try {
          await room.localParticipant.setCameraEnabled(true, {
            facingMode: input.cameraFacing,
            resolution: VideoPresets.h1080.resolution,
          });
          setIsCameraOff(false);
        } catch (camErr) {
          setIsCameraOff(true);
          setCallError(
            camErr instanceof Error
              ? `Camera unavailable (${camErr.message}). Audio only.`
              : "Camera permission denied. Audio only."
          );
        }
      } else {
        setIsCameraOff(input.call.callType !== "video" || isCameraOffRef.current);
      }

      syncFromRoom(room);
      void refreshAudioOutputDevices();
    },
    [
      disconnectRoom,
      finishCallUi,
      refreshAudioOutputDevices,
      startDurationTimer,
      stopPreviewStream,
      syncFromRoom,
    ]
  );

  const acquireLocalPreview = useCallback(
    async (callType: CallType, cameraFacing: "user" | "environment") => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        throw new Error(
          "Camera/microphone access is not supported in this browser"
        );
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: HD_AUDIO_CAPTURE_CONSTRAINTS,
          video:
            callType === "video"
              ? {
                  facingMode: cameraFacing,
                  ...HD_VIDEO_CAPTURE_CONSTRAINTS,
                }
              : false,
        });
        previewStreamRef.current = stream;
        setLocalStream(stream);
        return stream;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Permission denied";
        throw new Error(
          `Could not access ${callType === "video" ? "camera/microphone" : "microphone"}: ${msg}`
        );
      }
    },
    []
  );

  const startCall = useCallback(
    async (
      conversationId: string,
      callType: CallType,
      peer: CallParticipantProfile
    ) => {
      if (callStateRef.current !== "idle") return;

      ringtoneController.unlock();
      ringtoneController.setSourceState("direct", "none");
      setCallError(null);
      setEndReason(null);
      setPeerDisconnected(false);
      setIsRecipientRinging(false);
      setIsMuted(false);
      setIsCameraOff(callType !== "video");
      setRemotePeer(peer);
      setCallState("calling");

      try {
        await acquireLocalPreview(callType, facingMode);
      } catch (err) {
        cleanupMediaAndRoom();
        setCallState("idle");
        setRemotePeer(null);
        setCallError(
          err instanceof Error ? err.message : "Failed to access media devices"
        );
        return;
      }

      emitCallInitiate({ conversationId, callType }, (ack) => {
        if (!ack.ok || !ack.data) {
          const msg = ack.error || "Unable to start call";
          if (ack.data) {
            onCallRecordFinalizedRef.current?.(ack.data);
          }
          finishCallUi(msg);
          return;
        }
        setActiveCall(ack.data);
      });
    },
    [acquireLocalPreview, cleanupMediaAndRoom, facingMode, finishCallUi]
  );

  const acceptIncomingCall = useCallback(async () => {
    const call = activeCallRef.current;
    if (!call || callStateRef.current !== "ringing") return;

    ringtoneController.unlock();
    ringtoneController.setSourceState("direct", "none");
    setCallError(null);
    setCallState("connecting");

    emitCallAccept(call.id, (ack) => {
      if (!ack.ok || !ack.data) {
        finishCallUi(ack.error || "Failed to accept call");
        return;
      }
      const { call: acceptedCall, token, livekitUrl } = ack.data;
      setActiveCall(acceptedCall);

      if (!token || !livekitUrl) {
        emitCallEnd(call.id, "failed");
        finishCallUi("Missing LiveKit credentials for 1-to-1 call");
        return;
      }

      void connectToDirectLiveKitRoom({
        call: acceptedCall,
        livekitUrl,
        token,
        cameraFacing: facingMode,
      }).catch((err) => {
        emitCallEnd(call.id, "failed");
        finishCallUi(
          err instanceof Error
            ? err.message
            : "Failed to connect to LiveKit call"
        );
      });
    });
  }, [connectToDirectLiveKitRoom, facingMode, finishCallUi]);

  const rejectIncomingCall = useCallback(() => {
    const call = activeCallRef.current;
    if (!call) return;
    ringtoneController.unlock();
    ringtoneController.setSourceState("direct", "none");
    emitCallReject(call.id, (ack) => {
      finishCallUi("Declined", ack.data);
    });
  }, [finishCallUi]);

  const endActiveCall = useCallback(() => {
    ringtoneController.setSourceState("direct", "none");
    const call = activeCallRef.current;
    if (!call) {
      cleanupMediaAndRoom();
      setCallState("idle");
      return;
    }

    if (callStateRef.current === "calling") {
      emitCallCancel(call.id, (ack) => {
        finishCallUi("Call cancelled", ack.data);
      });
    } else if (callStateRef.current === "ringing") {
      emitCallReject(call.id, (ack) => {
        finishCallUi("Declined", ack.data);
      });
    } else {
      emitCallEnd(call.id, "completed", (ack) => {
        finishCallUi("Call ended", ack.data);
      });
    }
  }, [cleanupMediaAndRoom, finishCallUi]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    const room = roomRef.current;
    if (room) {
      void room.localParticipant
        .setMicrophoneEnabled(!nextMuted)
        .then(() => {
          setIsMuted(nextMuted);
          syncFromRoom(room);
        })
        .catch(() => {});
      return;
    }
    const stream = previewStreamRef.current;
    if (stream) {
      for (const track of stream.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
      setIsMuted(nextMuted);
    }
  }, [syncFromRoom]);

  const toggleCamera = useCallback(() => {
    const nextOff = !isCameraOffRef.current;
    const room = roomRef.current;
    if (room) {
      void room.localParticipant
        .setCameraEnabled(
          !nextOff,
          !nextOff
            ? {
                facingMode,
                resolution: VideoPresets.h1080.resolution,
              }
            : undefined
        )
        .then(() => {
          setIsCameraOff(nextOff);
          syncFromRoom(room);
        })
        .catch(() => {});
      return;
    }
    const stream = previewStreamRef.current;
    if (stream) {
      for (const track of stream.getVideoTracks()) {
        track.enabled = !nextOff;
      }
      setIsCameraOff(nextOff);
    }
  }, [syncFromRoom]);

  const switchCamera = useCallback(async () => {
    if (isSwitchingCameraRef.current) return;
    const nextFacing: "user" | "environment" =
      facingMode === "user" ? "environment" : "user";

    isSwitchingCameraRef.current = true;
    setIsSwitchingCamera(true);
    setCallError(null);

    try {
      const room = roomRef.current;
      if (room) {
        const camPub = room.localParticipant.getTrackPublication(
          Track.Source.Camera
        );
        const videoTrack = camPub?.track;
        let switched = false;
        if (videoTrack && videoTrack instanceof LocalVideoTrack) {
          try {
            await videoTrack.restartTrack({
              facingMode: nextFacing,
              resolution: VideoPresets.h1080.resolution,
            });
            switched = true;
          } catch {
            // Fall back to cycling videoinput devices (e.g. desktop multi-cam)
          }
        }
        if (!switched) {
          const videoDevices = await Room.getLocalDevices("videoinput", false);
          if (videoDevices.length > 1) {
            const currentId = videoTrack?.mediaStreamTrack?.getSettings?.().deviceId;
            const currentIdx = videoDevices.findIndex(
              (d) => d.deviceId === currentId
            );
            const nextDevice =
              videoDevices[(currentIdx + 1) % videoDevices.length];
            if (nextDevice?.deviceId) {
              await room.switchActiveDevice("videoinput", nextDevice.deviceId);
              switched = true;
            }
          }
        }
        if (switched) {
          setFacingMode(nextFacing);
          syncFromRoom(room);
        }
      } else if (previewStreamRef.current) {
        for (const t of previewStreamRef.current.getTracks()) {
          t.stop();
        }
        await acquireLocalPreview(
          activeCallRef.current?.callType ?? "video",
          nextFacing
        );
        setFacingMode(nextFacing);
      }
    } catch (err) {
      setCallError(
        err instanceof Error ? err.message : "Could not switch camera"
      );
    } finally {
      isSwitchingCameraRef.current = false;
      setIsSwitchingCamera(false);
    }
  }, [acquireLocalPreview, facingMode, syncFromRoom]);

  const toggleScreenShare = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !isScreenSharing;
    try {
      await room.localParticipant.setScreenShareEnabled(next);
      setIsScreenSharing(next);
      syncFromRoom(room);
    } catch {
      // User cancelled screen share prompt or unsupported
    }
  }, [isScreenSharing, syncFromRoom]);

  // Register Socket.IO signaling listeners
  useEffect(() => {
    if (!currentUserId) return;
    const socket = getSocket();

    const handleIncoming = (payload: CallIncomingPayload) => {
      if (callStateRef.current !== "idle") {
        socket.emit(
          SOCKET_EVENTS.CALL_BUSY,
          { callId: payload.call.id },
          (ack?: { ok?: boolean; data?: CallRecord }) => {
            if (ack?.ok && ack.data) {
              onCallRecordFinalizedRef.current?.(ack.data);
            }
          }
        );
        return;
      }
      setCallError(null);
      setEndReason(null);
      setIsMuted(false);
      setIsCameraOff(payload.call.callType !== "video");
      setIsRecipientRinging(true);
      setActiveCall(payload.call);
      setRemotePeer(payload.caller);
      setCallState("ringing");
      emitCallRinging(payload.call.id);
    };

    const handleRinging = (payload: { callId: string }) => {
      if (activeCallRef.current?.id === payload.callId) {
        setIsRecipientRinging(true);
      }
    };

    const handleAccepted = (payload: CallStateEventPayload) => {
      if (activeCallRef.current?.id !== payload.callId) return;
      ringtoneController.setSourceState("direct", "none");
      setActiveCall(payload.call);
      setCallState("connecting");

      if (!payload.token || !payload.livekitUrl) {
        emitCallEnd(payload.callId, "failed");
        finishCallUi("Missing LiveKit credentials for 1-to-1 call");
        return;
      }

      void connectToDirectLiveKitRoom({
        call: payload.call,
        livekitUrl: payload.livekitUrl,
        token: payload.token,
        cameraFacing: facingMode,
      }).catch((err) => {
        emitCallEnd(payload.callId, "failed");
        finishCallUi(
          err instanceof Error
            ? err.message
            : "Failed to establish LiveKit connection"
        );
      });
    };

    const handleRejected = (payload: CallStateEventPayload) => {
      if (activeCallRef.current?.id !== payload.callId) return;
      finishCallUi("Declined", payload.call);
    };

    const handleCancelled = (payload: CallStateEventPayload) => {
      if (activeCallRef.current?.id !== payload.callId) return;
      finishCallUi("Call cancelled", payload.call);
    };

    const handleBusy = (payload: CallStateEventPayload) => {
      if (
        activeCallRef.current &&
        activeCallRef.current.id !== payload.callId
      ) {
        return;
      }
      finishCallUi("User is busy on another call", payload.call);
    };

    const handleEnded = (payload: CallStateEventPayload) => {
      if (activeCallRef.current?.id !== payload.callId) return;
      const reasonLabel =
        payload.reason === "no_answer" || payload.call.status === "missed"
          ? "No answer"
          : payload.call.status === "failed"
            ? "Call failed"
            : "Call ended";
      finishCallUi(reasonLabel, payload.call);
    };

    const handleSocketReconnectSync = () => {
      const currentCall = activeCallRef.current;
      if (!currentCall || callStateRef.current === "idle") return;
      void getActiveCall()
        .then((serverCall) => {
          if (!serverCall || serverCall.id !== currentCall.id) {
            if (
              callStateRef.current === "calling" ||
              callStateRef.current === "ringing"
            ) {
              finishCallUi("No answer");
            } else if (callStateRef.current !== "ended") {
              finishCallUi("Call ended");
            }
          }
        })
        .catch(() => {});
    };

    const handleParticipantDisconnected = (
      payload: CallParticipantDisconnectedPayload
    ) => {
      if (activeCallRef.current?.id !== payload.callId) return;
      setPeerDisconnected(true);
    };

    socket.on("connect", handleSocketReconnectSync);
    socket.on(SOCKET_EVENTS.CALL_INCOMING, handleIncoming);
    socket.on(SOCKET_EVENTS.CALL_RINGING, handleRinging);
    socket.on(SOCKET_EVENTS.CALL_ACCEPTED, handleAccepted);
    socket.on(SOCKET_EVENTS.CALL_REJECTED, handleRejected);
    socket.on(SOCKET_EVENTS.CALL_CANCELLED, handleCancelled);
    socket.on(SOCKET_EVENTS.CALL_BUSY, handleBusy);
    socket.on(SOCKET_EVENTS.CALL_ENDED, handleEnded);
    socket.on(
      SOCKET_EVENTS.CALL_PARTICIPANT_DISCONNECTED,
      handleParticipantDisconnected
    );

    return () => {
      socket.off("connect", handleSocketReconnectSync);
      socket.off(SOCKET_EVENTS.CALL_INCOMING, handleIncoming);
      socket.off(SOCKET_EVENTS.CALL_RINGING, handleRinging);
      socket.off(SOCKET_EVENTS.CALL_ACCEPTED, handleAccepted);
      socket.off(SOCKET_EVENTS.CALL_REJECTED, handleRejected);
      socket.off(SOCKET_EVENTS.CALL_CANCELLED, handleCancelled);
      socket.off(SOCKET_EVENTS.CALL_BUSY, handleBusy);
      socket.off(SOCKET_EVENTS.CALL_ENDED, handleEnded);
      socket.off(
        SOCKET_EVENTS.CALL_PARTICIPANT_DISCONNECTED,
        handleParticipantDisconnected
      );
    };
  }, [
    connectToDirectLiveKitRoom,
    currentUserId,
    facingMode,
    finishCallUi,
  ]);

  // Keep outgoing ringback / incoming ringtone synced with call state
  useEffect(() => {
    ringtoneController.attachPassiveUnlock();
  }, []);

  useEffect(() => {
    const mode = resolveDirectRingtoneMode({
      callState,
      hasLocalStreamOrCall: localStream !== null || activeCall !== null,
      conversationId: activeCall?.conversationId,
      mutedConversationIds,
    });
    ringtoneController.setSourceState("direct", mode);
  }, [activeCall, callState, localStream, mutedConversationIds]);

  // Clean up on tab close / refresh / unmount
  useEffect(() => {
    const handleBeforeUnload = () => {
      ringtoneController.setSourceState("direct", "none");
      const call = activeCallRef.current;
      if (call) {
        if (callStateRef.current === "calling") {
          emitCallCancel(call.id);
        } else if (callStateRef.current === "ringing") {
          emitCallReject(call.id);
        } else {
          emitCallEnd(call.id, "completed");
        }
      }
      cleanupMediaAndRoom();
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      ringtoneController.setSourceState("direct", "none");
      clearTimers();
      cleanupMediaAndRoom();
    };
  }, [cleanupMediaAndRoom, clearTimers]);

  return {
    callState,
    activeCall,
    remotePeer,
    localStream,
    remoteStream,
    isMuted,
    isCameraOff,
    isSwitchingCamera,
    isScreenSharing,
    elapsedSeconds,
    callError,
    endReason,
    peerDisconnected,
    isRecipientRinging,
    audioOutputDevices,
    activeAudioOutputId,
    videoQuality,
    callStats,
    localAudioLevel,
    remoteAudioLevel,
    clearCallError: () => setCallError(null),
    startCall,
    acceptIncomingCall,
    rejectIncomingCall,
    endActiveCall,
    toggleMute,
    toggleCamera,
    switchCamera,
    toggleScreenShare,
    selectAudioOutput,
  };
}
