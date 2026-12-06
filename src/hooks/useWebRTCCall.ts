"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getActiveCall, getIceServers } from "@/lib/api";
import {
  emitCallAccept,
  emitCallAnswer,
  emitCallCancel,
  emitCallEnd,
  emitCallIceCandidate,
  emitCallInitiate,
  emitCallOffer,
  emitCallReject,
  emitCallRinging,
  getSocket,
  SOCKET_EVENTS,
  type CallIceCandidatePayload,
  type CallIncomingPayload,
  type CallParticipantDisconnectedPayload,
  type CallSdpPayload,
  type CallStateEventPayload,
} from "@/lib/socket";
import type {
  CallParticipantProfile,
  CallRecord,
  CallType,
  CallUiState,
} from "@/types/chat";
import {
  AdaptiveQualityController,
  applyAdaptiveProfileToPeerConnection,
  detectCameraCapabilities,
  extractNetworkMetricsFromStats,
  getMaxSupportedProfileLevel,
  getProfileByLevel,
  preferHighClarityVideoCodecs,
  type RawStatsSnapshot,
  type VideoQualityProfile,
} from "@/lib/webrtc/adaptiveQuality";
import { switchCameraStreamAndTracks } from "@/lib/webrtc/cameraSwitch";
import { ringtoneController } from "@/lib/webrtc/ringtone";
import { resolveDirectRingtoneMode } from "@/lib/conversationMute";

type UseWebRTCCallOptions = {
  currentUserId: string | null;
  onCallRecordFinalized?: (call: CallRecord) => void;
  mutedConversationIds?: ReadonlySet<string>;
};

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
  const screenStreamRef = useRef<MediaStream | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);
  const [endReason, setEndReason] = useState<string | null>(null);
  const [peerDisconnected, setPeerDisconnected] = useState(false);
  const [isRecipientRinging, setIsRecipientRinging] = useState(false);
  const [videoQuality, setVideoQuality] = useState<VideoQualityProfile>(() =>
    getProfileByLevel("very_good")
  );

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef<CallRecord | null>(null);
  const callStateRef = useRef<CallUiState>("idle");
  const isCameraOffRef = useRef(false);
  const isSwitchingCameraRef = useRef(false);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const statsTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const endedResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const iceRestartAttemptedRef = useRef(false);
  const qualityControllerRef = useRef<AdaptiveQualityController | null>(null);
  const prevStatsSnapshotRef = useRef<RawStatsSnapshot | null>(null);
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
    isCameraOffRef.current = isCameraOff;
  }, [isCameraOff]);

  const clearTimers = useCallback(() => {
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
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

  const cleanupMediaAndPeer = useCallback(() => {
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);

    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }

    pendingIceCandidatesRef.current = [];
    iceRestartAttemptedRef.current = false;
    qualityControllerRef.current = null;
    prevStatsSnapshotRef.current = null;
    setVideoQuality(getProfileByLevel("very_good"));
    setIsMuted(false);
    setIsCameraOff(false);
    setIsSwitchingCamera(false);
    isSwitchingCameraRef.current = false;
    peerConnectionsRef.current.clear();
    setPeerDisconnected(false);
  }, []);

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
      cleanupMediaAndPeer();
      setEndReason(reason);
      setCallState("ended");
      setIsRecipientRinging(false);
      if (finalizedCall) {
        onCallRecordFinalizedRef.current?.(finalizedCall);
      }
      scheduleResetToIdle();
    },
    [cleanupMediaAndPeer, clearTimers, scheduleResetToIdle]
  );

  const acquireUserMedia = useCallback(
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
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video:
            callType === "video"
              ? {
                  facingMode: cameraFacing,
                  width: { ideal: 1920 },
                  height: { ideal: 1080 },
                  frameRate: { ideal: 30 },
                }
              : false,
        });
        localStreamRef.current = stream;
        setLocalStream(stream);

        if (callType === "video") {
          const videoTrack = stream.getVideoTracks()[0];
          const caps = detectCameraCapabilities(videoTrack);
          const maxLevel = getMaxSupportedProfileLevel(caps);
          const controller = new AdaptiveQualityController("very_good", maxLevel);
          qualityControllerRef.current = controller;
          setVideoQuality(controller.getCurrentProfile());
        }

        return stream;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Permission denied";
        throw new Error(
          `Could not access ${callType === "video" ? "camera/microphone" : "microphone"}: ${msg}`
        );
      }
    },
    []
  );

  const createPeerConnection = useCallback(
    async (callId: string, stream: MediaStream) => {
      const iceServers = await getIceServers().catch(() => [
        { urls: "stun:stun.l.google.com:19302" },
      ]);

      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;
      peerConnectionsRef.current.set(callId, pc);

      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }

      if (activeCallRef.current?.callType === "video") {
        preferHighClarityVideoCodecs(pc);
      }

      if (qualityControllerRef.current) {
        void applyAdaptiveProfileToPeerConnection(
          pc,
          stream,
          qualityControllerRef.current.getCurrentProfile(),
          isCameraOffRef.current
        );
      }

      const incomingStream = new MediaStream();
      setRemoteStream(incomingStream);

      pc.ontrack = (event) => {
        for (const streamItem of event.streams) {
          for (const track of streamItem.getTracks()) {
            if (!incomingStream.getTrackById(track.id)) {
              incomingStream.addTrack(track);
            }
          }
        }
        if (event.track && !incomingStream.getTrackById(event.track.id)) {
          incomingStream.addTrack(event.track);
        }
        setRemoteStream(new MediaStream(incomingStream.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          emitCallIceCandidate(callId, event.candidate.toJSON());
        }
      };

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === "connected" || state === "completed") {
          iceRestartAttemptedRef.current = false;
          setPeerDisconnected(false);
          setCallState("connected");
          startDurationTimer();

          if (
            activeCallRef.current?.callType === "video" &&
            !statsTimerRef.current
          ) {
            statsTimerRef.current = setInterval(() => {
              const currentPc = pcRef.current;
              const controller = qualityControllerRef.current;
              if (!currentPc || !controller) return;

              void currentPc
                .getStats()
                .then((report) => {
                  const { metrics, snapshot } = extractNetworkMetricsFromStats(
                    report,
                    prevStatsSnapshotRef.current
                  );
                  prevStatsSnapshotRef.current = snapshot;
                  const result = controller.update(metrics, Date.now());
                  if (result.changed) {
                    setVideoQuality(result.profile);
                    void applyAdaptiveProfileToPeerConnection(
                      currentPc,
                      localStreamRef.current,
                      result.profile,
                      isCameraOffRef.current
                    );
                  }
                })
                .catch(() => {});
            }, 2000);
          }
        } else if (state === "disconnected") {
          setPeerDisconnected(true);
          if (!iceRestartAttemptedRef.current) {
            iceRestartAttemptedRef.current = true;
            try {
              pc.restartIce();
            } catch {
              // Ignore if restartIce is unsupported
            }
          }
        } else if (state === "failed") {
          if (!iceRestartAttemptedRef.current) {
            iceRestartAttemptedRef.current = true;
            try {
              pc.restartIce();
              return;
            } catch {
              // Fall through to end call
            }
          }
          const current = activeCallRef.current;
          if (current) {
            emitCallEnd(current.id, "failed");
            finishCallUi("Connection failed");
          }
        }
      };

      return pc;
    },
    [finishCallUi, startDurationTimer]
  );

  const flushPendingIceCandidates = useCallback(async (pc: RTCPeerConnection) => {
    const queued = [...pendingIceCandidatesRef.current];
    pendingIceCandidatesRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale candidate errors
      }
    }
  }, []);

  const startCall = useCallback(
    async (
      conversationId: string,
      callType: CallType,
      peer: CallParticipantProfile
    ) => {
      if (callStateRef.current !== "idle") return;

      ringtoneController.unlock();
      setCallError(null);
      setEndReason(null);
      setIsRecipientRinging(false);
      setRemotePeer(peer);
      setCallState("calling");

      try {
        await acquireUserMedia(callType, facingMode);
      } catch (err) {
        ringtoneController.setSourceState("direct", "none");
        cleanupMediaAndPeer();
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
    [acquireUserMedia, cleanupMediaAndPeer, facingMode, finishCallUi]
  );

  const acceptIncomingCall = useCallback(async () => {
    const call = activeCallRef.current;
    if (!call || callStateRef.current !== "ringing") return;

    ringtoneController.unlock();
    ringtoneController.setSourceState("direct", "none");
    setCallError(null);
    setCallState("connecting");

    try {
      const stream = await acquireUserMedia(call.callType, facingMode);
      await createPeerConnection(call.id, stream);

      emitCallAccept(call.id, (ack) => {
        if (!ack.ok || !ack.data) {
          finishCallUi(ack.error || "Failed to accept call");
          return;
        }
        setActiveCall(ack.data);
      });
    } catch (err) {
      emitCallReject(call.id);
      finishCallUi(
        err instanceof Error ? err.message : "Microphone/camera permission denied"
      );
    }
  }, [acquireUserMedia, createPeerConnection, facingMode, finishCallUi]);

  const rejectIncomingCall = useCallback(() => {
    const call = activeCallRef.current;
    if (!call) return;
    ringtoneController.unlock();
    ringtoneController.setSourceState("direct", "none");
    emitCallReject(call.id, (ack) => {
      finishCallUi("Call declined", ack.data);
    });
  }, [finishCallUi]);

  const endActiveCall = useCallback(() => {
    ringtoneController.setSourceState("direct", "none");
    const call = activeCallRef.current;
    if (!call) {
      cleanupMediaAndPeer();
      setCallState("idle");
      return;
    }

    if (callStateRef.current === "calling") {
      emitCallCancel(call.id, (ack) => {
        finishCallUi("Call cancelled", ack.data);
      });
    } else if (callStateRef.current === "ringing") {
      emitCallReject(call.id, (ack) => {
        finishCallUi("Call declined", ack.data);
      });
    } else {
      emitCallEnd(call.id, "completed", (ack) => {
        finishCallUi("Call ended", ack.data);
      });
    }
  }, [cleanupMediaAndPeer, finishCallUi]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !isMuted;
    for (const track of stream.getAudioTracks()) {
      track.enabled = !nextMuted;
    }
    setIsMuted(nextMuted);
  }, [isMuted]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextOff = !isCameraOff;
    for (const track of stream.getVideoTracks()) {
      track.enabled = !nextOff;
    }
    setIsCameraOff(nextOff);
  }, [isCameraOff]);

  const switchCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const pc = pcRef.current;
    if (!stream || !pc || isSwitchingCameraRef.current) return;

    isSwitchingCameraRef.current = true;
    setIsSwitchingCamera(true);
    setCallError(null);

    try {
      const peerConnections = Array.from(
        new Set([pc, ...peerConnectionsRef.current.values()])
      );
      const isAudioOnly =
        qualityControllerRef.current?.getCurrentProfile().level === "critical";

      const result = await switchCameraStreamAndTracks({
        localStream: stream,
        peerConnections,
        currentFacing: facingMode,
        isCameraOff: isCameraOffRef.current,
        isAudioOnlyFallback: isAudioOnly,
      });

      localStreamRef.current = result.updatedStream;
      setLocalStream(result.updatedStream);
      setFacingMode(result.nextFacing);

      if (qualityControllerRef.current) {
        const caps = detectCameraCapabilities(result.newVideoTrack);
        qualityControllerRef.current.setMaxSupportedLevel(
          getMaxSupportedProfileLevel(caps)
        );
        const currentProfile = qualityControllerRef.current.getCurrentProfile();
        setVideoQuality(currentProfile);
        await Promise.all(
          peerConnections.map((peer) =>
            applyAdaptiveProfileToPeerConnection(
              peer,
              result.updatedStream,
              currentProfile,
              isCameraOffRef.current
            )
          )
        );
      }
    } catch (err) {
      setCallError(
        err instanceof Error ? err.message : "Could not switch camera"
      );
    } finally {
      isSwitchingCameraRef.current = false;
      setIsSwitchingCamera(false);
    }
  }, [facingMode]);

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

    const handleAccepted = async (payload: CallStateEventPayload) => {
      if (activeCallRef.current?.id !== payload.callId) return;
      ringtoneController.setSourceState("direct", "none");
      setActiveCall(payload.call);
      setCallState("connecting");

      try {
        const stream = localStreamRef.current;
        if (!stream) return;
        const pc = await createPeerConnection(payload.callId, stream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        emitCallOffer(payload.callId, offer);
      } catch {
        emitCallEnd(payload.callId, "failed");
        finishCallUi("Failed to establish WebRTC connection");
      }
    };

    const handleOffer = async (payload: CallSdpPayload) => {
      if (activeCallRef.current?.id !== payload.callId) return;
      const pc = pcRef.current;
      if (!pc) return;

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await flushPendingIceCandidates(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        emitCallAnswer(payload.callId, answer);
      } catch {
        emitCallEnd(payload.callId, "failed");
        finishCallUi("Failed to handle call offer");
      }
    };

    const handleAnswer = async (payload: CallSdpPayload) => {
      if (activeCallRef.current?.id !== payload.callId) return;
      const pc = pcRef.current;
      if (!pc) return;

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await flushPendingIceCandidates(pc);
      } catch {
        emitCallEnd(payload.callId, "failed");
        finishCallUi("Failed to handle call answer");
      }
    };

    const handleIceCandidate = async (payload: CallIceCandidatePayload) => {
      if (activeCallRef.current?.id !== payload.callId) return;
      const pc = pcRef.current;
      if (!pc || !pc.remoteDescription) {
        pendingIceCandidatesRef.current.push(payload.candidate);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      } catch {
        // Ignore invalid ICE candidates
      }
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
            if (callStateRef.current === "calling" || callStateRef.current === "ringing") {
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
    socket.on(SOCKET_EVENTS.CALL_OFFER, handleOffer);
    socket.on(SOCKET_EVENTS.CALL_ANSWER, handleAnswer);
    socket.on(SOCKET_EVENTS.CALL_ICE_CANDIDATE, handleIceCandidate);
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
      socket.off(SOCKET_EVENTS.CALL_OFFER, handleOffer);
      socket.off(SOCKET_EVENTS.CALL_ANSWER, handleAnswer);
      socket.off(SOCKET_EVENTS.CALL_ICE_CANDIDATE, handleIceCandidate);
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
    currentUserId,
    createPeerConnection,
    finishCallUi,
    flushPendingIceCandidates,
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
      cleanupMediaAndPeer();
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      ringtoneController.setSourceState("direct", "none");
      clearTimers();
      cleanupMediaAndPeer();
    };
  }, [cleanupMediaAndPeer, clearTimers]);

  const stopScreenShare = useCallback(async () => {
    const screenStream = screenStreamRef.current;
    if (screenStream) {
      screenStream.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    const cameraTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
    const sender = pcRef.current
      ?.getSenders()
      .find((s) => s.track?.kind === "video");
    if (sender && cameraTrack) {
      await sender.replaceTrack(cameraTrack).catch(() => {});
    }
    setIsScreenSharing(false);
  }, []);

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharing) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setCallError("Screen sharing is not supported in this browser.");
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenStreamRef.current = displayStream;

      const sender = pcRef.current
        ?.getSenders()
        .find((s) => s.track?.kind === "video");
      if (sender) {
        await sender.replaceTrack(screenTrack);
      } else if (pcRef.current) {
        pcRef.current.addTrack(screenTrack, displayStream);
      }

      screenTrack.onended = () => {
        void stopScreenShare();
      };
      setIsScreenSharing(true);
    } catch {
      // User cancelled screen share prompt
    }
  }, [isScreenSharing, stopScreenShare]);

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
    videoQuality,
    clearCallError: () => setCallError(null),
    startCall,
    acceptIncomingCall,
    rejectIncomingCall,
    endActiveCall,
    toggleMute,
    toggleCamera,
    switchCamera,
    toggleScreenShare,
  };
}
