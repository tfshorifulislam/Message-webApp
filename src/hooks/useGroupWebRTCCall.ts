"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getActiveGroupCalls, getIceServers } from "@/lib/api";
import {
  emitGroupCallAnswer,
  emitGroupCallCamera,
  emitGroupCallEnd,
  emitGroupCallIceCandidate,
  emitGroupCallJoin,
  emitGroupCallLeave,
  emitGroupCallMute,
  emitGroupCallOffer,
  emitGroupCallParticipantUpdate,
  emitGroupCallStart,
  getSocket,
  SOCKET_EVENTS,
  type GroupCallEndedPayload,
  type GroupCallIncomingPayload,
  type GroupCallMediaTogglePayload,
  type GroupCallParticipantJoinedPayload,
  type GroupCallParticipantLeftPayload,
  type GroupCallParticipantUpdatePayload,
  type GroupCallRelayIcePayload,
  type GroupCallRelaySdpPayload,
} from "@/lib/socket";
import type {
  ActiveGroupCallSummary,
  CallRecord,
  CallType,
  GroupCallConnectionStatus,
  GroupCallParticipant,
  GroupCallUiState,
} from "@/types/chat";
import {
  AdaptiveQualityController,
  applyAdaptiveProfileToPeerConnection,
  detectCameraCapabilities,
  extractNetworkMetricsFromStats,
  getMaxSupportedProfileLevel,
  getProfileByLevel,
  type RawStatsSnapshot,
  type VideoQualityLevel,
  type VideoQualityProfile,
} from "@/lib/webrtc/adaptiveQuality";
import { switchCameraStreamAndTracks } from "@/lib/webrtc/cameraSwitch";

type UseGroupWebRTCCallOptions = {
  currentUserId: string | null;
  onCallRecordFinalized?: (call: CallRecord) => void;
};

function getGroupMaxProfileLevel(
  cameraMaxLevel: VideoQualityLevel,
  remotePeerCount: number
): VideoQualityLevel {
  const order: VideoQualityLevel[] = [
    "critical",
    "weak",
    "medium",
    "good",
    "very_good",
    "excellent",
  ];
  let capByPeers: VideoQualityLevel = "excellent";
  if (remotePeerCount >= 5) {
    capByPeers = "medium";
  } else if (remotePeerCount >= 3) {
    capByPeers = "good";
  } else if (remotePeerCount >= 2) {
    capByPeers = "very_good";
  }
  const camIdx = order.indexOf(cameraMaxLevel);
  const peerIdx = order.indexOf(capByPeers);
  return order[Math.min(camIdx, peerIdx)] ?? "good";
}

export function useGroupWebRTCCall({
  currentUserId,
  onCallRecordFinalized,
}: UseGroupWebRTCCallOptions) {
  const [groupCallState, setGroupCallState] = useState<GroupCallUiState>("idle");
  const [activeGroupCall, setActiveGroupCall] =
    useState<ActiveGroupCallSummary | null>(null);
  const [incomingGroupCall, setIncomingGroupCall] =
    useState<GroupCallIncomingPayload | null>(null);
  const [activeCallsByConversation, setActiveCallsByConversation] = useState<
    Record<string, ActiveGroupCallSummary>
  >({});
  const [participants, setParticipants] = useState<GroupCallParticipant[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>(
    {}
  );
  const [speakingUsers, setSpeakingUsers] = useState<Record<string, boolean>>({});
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [isSwitchingCamera, setIsSwitchingCamera] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);
  const [endReason, setEndReason] = useState<string | null>(null);
  const [videoQuality, setVideoQuality] = useState<VideoQualityProfile>(() =>
    getProfileByLevel("good")
  );
  const [audioOutputDevices, setAudioOutputDevices] = useState<MediaDeviceInfo[]>(
    []
  );
  const [selectedAudioOutputId, setSelectedAudioOutputId] =
    useState<string>("default");

  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceByUserRef = useRef<Map<string, RTCIceCandidateInit[]>>(
    new Map()
  );
  const iceServersRef = useRef<RTCIceServer[]>([
    { urls: "stun:stun.l.google.com:19302" },
  ]);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamsRef = useRef<Record<string, MediaStream>>({});
  const activeGroupCallRef = useRef<ActiveGroupCallSummary | null>(null);
  const groupCallStateRef = useRef<GroupCallUiState>("idle");
  const isMutedRef = useRef(false);
  const isCameraOffRef = useRef(false);
  const isSwitchingCameraRef = useRef(false);
  const cameraMaxLevelRef = useRef<VideoQualityLevel>("very_good");
  const qualityControllerRef = useRef<AdaptiveQualityController | null>(null);
  const prevStatsByUserRef = useRef<Map<string, RawStatsSnapshot>>(new Map());

  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const statsTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const speakingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const endedResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analysersRef = useRef<
    Map<string, { analyser: AnalyserNode; source: MediaStreamAudioSourceNode }>
  >(new Map());
  const onCallRecordFinalizedRef = useRef(onCallRecordFinalized);

  useEffect(() => {
    onCallRecordFinalizedRef.current = onCallRecordFinalized;
  }, [onCallRecordFinalized]);

  useEffect(() => {
    activeGroupCallRef.current = activeGroupCall;
  }, [activeGroupCall]);

  useEffect(() => {
    groupCallStateRef.current = groupCallState;
  }, [groupCallState]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isCameraOffRef.current = isCameraOff;
  }, [isCameraOff]);

  useEffect(() => {
    remoteStreamsRef.current = remoteStreams;
  }, [remoteStreams]);

  const clearTimers = useCallback(() => {
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
    if (statsTimerRef.current) {
      clearInterval(statsTimerRef.current);
      statsTimerRef.current = null;
    }
    if (speakingTimerRef.current) {
      clearInterval(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    if (endedResetTimerRef.current) {
      clearTimeout(endedResetTimerRef.current);
      endedResetTimerRef.current = null;
    }
  }, []);

  const cleanupSpeakingDetectors = useCallback(() => {
    for (const entry of analysersRef.current.values()) {
      try {
        entry.source.disconnect();
      } catch {
        // Ignore disconnect error
      }
    }
    analysersRef.current.clear();
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    setSpeakingUsers({});
  }, []);

  const cleanupPeerConnections = useCallback(() => {
    for (const pc of peerConnectionsRef.current.values()) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
    }
    peerConnectionsRef.current.clear();
    pendingIceByUserRef.current.clear();
    prevStatsByUserRef.current.clear();
    setRemoteStreams({});
  }, []);

  const cleanupLocalMedia = useCallback(() => {
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    setLocalStream(null);
  }, []);

  const resetCallResources = useCallback(() => {
    clearTimers();
    cleanupSpeakingDetectors();
    cleanupPeerConnections();
    cleanupLocalMedia();
    qualityControllerRef.current = null;
    setParticipants([]);
    setIsMuted(false);
    setIsCameraOff(false);
    setFacingMode("user");
    setIsSwitchingCamera(false);
    isSwitchingCameraRef.current = false;
    setElapsedSeconds(0);
  }, [
    cleanupLocalMedia,
    cleanupPeerConnections,
    cleanupSpeakingDetectors,
    clearTimers,
  ]);

  const scheduleEndedReset = useCallback(
    (reason: string) => {
      resetCallResources();
      setEndReason(reason);
      setGroupCallState("ended");
      endedResetTimerRef.current = setTimeout(() => {
        setGroupCallState("idle");
        setActiveGroupCall(null);
        setEndReason(null);
      }, 1500);
    },
    [resetCallResources]
  );

  // Fetch initial active group calls & audio output devices when authenticated
  useEffect(() => {
    if (!currentUserId) return;

    void getActiveGroupCalls()
      .then((list) => {
        const map: Record<string, ActiveGroupCallSummary> = {};
        for (const item of list) {
          map[item.conversationId] = item;
        }
        setActiveCallsByConversation(map);
      })
      .catch(() => {});

    if (typeof navigator !== "undefined" && navigator.mediaDevices?.enumerateDevices) {
      void navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => {
          setAudioOutputDevices(
            devices.filter((d) => d.kind === "audiooutput")
          );
        })
        .catch(() => {});
    }
  }, [currentUserId]);

  const loadIceServers = useCallback(async () => {
    try {
      const servers = await getIceServers();
      if (servers.length > 0) {
        iceServersRef.current = servers;
      }
    } catch {
      // Fallback to default STUN
    }
  }, []);

  const acquireLocalMedia = useCallback(
    async (callType: CallType): Promise<MediaStream> => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        throw new Error("Media devices are not supported in this browser");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video:
          callType === "video"
            ? {
                facingMode: "user",
                width: { ideal: 1280 },
                height: { ideal: 720 },
                frameRate: { ideal: 30 },
              }
            : false,
      });

      if (callType === "video") {
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          const caps = detectCameraCapabilities(videoTrack);
          cameraMaxLevelRef.current = getMaxSupportedProfileLevel(caps);
        }
      }

      localStreamRef.current = stream;
      setLocalStream(stream);
      setIsMuted(false);
      setIsCameraOff(callType === "audio");
      setFacingMode("user");
      return stream;
    },
    []
  );

  // Speaking detector loop
  const syncSpeakingAnalysers = useCallback(() => {
    if (typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!audioContextRef.current) {
      audioContextRef.current = new AudioCtx();
    }
    const ctx = audioContextRef.current;

    const registerStream = (key: string, stream: MediaStream | null) => {
      if (!stream || stream.getAudioTracks().length === 0) return;
      if (analysersRef.current.has(key)) return;
      try {
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analysersRef.current.set(key, { analyser, source });
      } catch {
        // Ignore browser audio source errors
      }
    };

    if (currentUserId) {
      registerStream(currentUserId, localStreamRef.current);
    }
    for (const [uid, stream] of Object.entries(remoteStreamsRef.current)) {
      registerStream(uid, stream);
    }
  }, [currentUserId]);

  useEffect(() => {
    if (groupCallState !== "connected" && groupCallState !== "connecting") {
      return;
    }

    syncSpeakingAnalysers();

    if (!speakingTimerRef.current) {
      speakingTimerRef.current = setInterval(() => {
        syncSpeakingAnalysers();
        const nextSpeaking: Record<string, boolean> = {};
        const data = new Uint8Array(128);

        for (const [uid, { analyser }] of analysersRef.current.entries()) {
          if (uid === currentUserId && isMutedRef.current) {
            nextSpeaking[uid] = false;
            continue;
          }
          analyser.getByteTimeDomainData(data);
          let sumSquares = 0;
          for (let i = 0; i < data.length; i++) {
            const centered = (data[i] - 128) / 128;
            sumSquares += centered * centered;
          }
          const rms = Math.sqrt(sumSquares / data.length);
          nextSpeaking[uid] = rms > 0.035;
        }

        setSpeakingUsers(nextSpeaking);
      }, 180);
    }

    return () => {
      if (speakingTimerRef.current) {
        clearInterval(speakingTimerRef.current);
        speakingTimerRef.current = null;
      }
    };
  }, [currentUserId, groupCallState, remoteStreams, localStream, syncSpeakingAnalysers]);

  // Adaptive quality monitoring across all active peer connections
  useEffect(() => {
    if (groupCallState !== "connected") return;
    if (activeGroupCall?.callType !== "video") return;

    const maxLevel = getGroupMaxProfileLevel(
      cameraMaxLevelRef.current,
      Math.max(1, peerConnectionsRef.current.size)
    );
    if (!qualityControllerRef.current) {
      qualityControllerRef.current = new AdaptiveQualityController(
        "very_good",
        maxLevel
      );
      setVideoQuality(qualityControllerRef.current.getCurrentProfile());
    } else {
      qualityControllerRef.current.setMaxSupportedLevel(maxLevel);
    }

    const runAdaptiveStep = async () => {
      const controller = qualityControllerRef.current;
      if (!controller || peerConnectionsRef.current.size === 0) return;

      let worstMetrics:
        | ReturnType<typeof extractNetworkMetricsFromStats>["metrics"]
        | null = null;

      for (const [uid, pc] of peerConnectionsRef.current.entries()) {
        if (pc.connectionState !== "connected") continue;
        try {
          const stats = await pc.getStats();
          const prev = prevStatsByUserRef.current.get(uid) ?? null;
          const { metrics, snapshot } = extractNetworkMetricsFromStats(
            stats,
            prev
          );
          prevStatsByUserRef.current.set(uid, snapshot);

          if (
            !worstMetrics ||
            metrics.packetLossRate > worstMetrics.packetLossRate ||
            metrics.rttMs > worstMetrics.rttMs
          ) {
            worstMetrics = metrics;
          }
        } catch {
          // Ignore transient stats errors
        }
      }

      if (!worstMetrics) return;

      const decision = controller.update(worstMetrics, Date.now());
      if (decision.changed) {
        setVideoQuality(decision.profile);
        for (const pc of peerConnectionsRef.current.values()) {
          await applyAdaptiveProfileToPeerConnection(
            pc,
            localStreamRef.current,
            decision.profile,
            isCameraOffRef.current
          );
        }
      }
    };

    statsTimerRef.current = setInterval(() => {
      void runAdaptiveStep();
    }, 2500);

    return () => {
      if (statsTimerRef.current) {
        clearInterval(statsTimerRef.current);
        statsTimerRef.current = null;
      }
    };
  }, [activeGroupCall?.callType, groupCallState, participants.length]);

  const flushPendingIceCandidates = useCallback(
    async (remoteUserId: string, pc: RTCPeerConnection) => {
      const queued = pendingIceByUserRef.current.get(remoteUserId);
      if (!queued || queued.length === 0) return;
      pendingIceByUserRef.current.delete(remoteUserId);

      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale ICE candidate
        }
      }
    },
    []
  );

  const updateParticipantStatusLocal = useCallback(
    (userId: string, status: GroupCallConnectionStatus) => {
      setParticipants((prev) =>
        prev.map((p) =>
          p.userId === userId ? { ...p, connectionStatus: status } : p
        )
      );
    },
    []
  );

  const createPeerConnectionForUser = useCallback(
    (remoteUserId: string, callId: string): RTCPeerConnection => {
      const existing = peerConnectionsRef.current.get(remoteUserId);
      if (existing && existing.signalingState !== "closed") {
        return existing;
      }

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
      });

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.ontrack = (event) => {
        const stream =
          event.streams[0] || new MediaStream([event.track]);
        setRemoteStreams((prev) => ({
          ...prev,
          [remoteUserId]: stream,
        }));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          emitGroupCallIceCandidate(
            callId,
            remoteUserId,
            event.candidate.toJSON()
          );
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === "connected") {
          updateParticipantStatusLocal(remoteUserId, "connected");
          setGroupCallState("connected");
          if (activeGroupCallRef.current?.callType === "video") {
            const maxLevel = getGroupMaxProfileLevel(
              cameraMaxLevelRef.current,
              peerConnectionsRef.current.size
            );
            const profile =
              qualityControllerRef.current?.getCurrentProfile() ??
              getProfileByLevel(maxLevel);
            void applyAdaptiveProfileToPeerConnection(
              pc,
              localStreamRef.current,
              profile,
              isCameraOffRef.current
            );
          }
        } else if (state === "connecting") {
          updateParticipantStatusLocal(remoteUserId, "connecting");
        } else if (state === "disconnected") {
          updateParticipantStatusLocal(remoteUserId, "reconnecting");
        } else if (state === "failed") {
          updateParticipantStatusLocal(remoteUserId, "reconnecting");
          try {
            pc.restartIce();
          } catch {
            // Ignore restartIce failure
          }
        }
      };

      peerConnectionsRef.current.set(remoteUserId, pc);
      return pc;
    },
    [updateParticipantStatusLocal]
  );

  const startDurationTimer = useCallback(() => {
    if (durationTimerRef.current) return;
    setElapsedSeconds(0);
    durationTimerRef.current = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
  }, []);

  // Start a new group call
  const startGroupCall = useCallback(
    async (conversationId: string, callType: CallType) => {
      if (!currentUserId || groupCallStateRef.current !== "idle") return;

      setCallError(null);
      setEndReason(null);
      setGroupCallState("connecting");

      try {
        await loadIceServers();
        await acquireLocalMedia(callType);

        emitGroupCallStart({ conversationId, callType }, (ack) => {
          if (!ack.ok || !ack.data) {
            setCallError(ack.error || "Failed to start group call");
            resetCallResources();
            setGroupCallState("idle");
            return;
          }

          const { summary } = ack.data;
          setActiveGroupCall(summary);
          setParticipants(summary.participants);
          setActiveCallsByConversation((prev) => ({
            ...prev,
            [conversationId]: summary,
          }));
          setGroupCallState("connected");
          startDurationTimer();
        });
      } catch (err) {
        setCallError(
          err instanceof Error ? err.message : "Could not access camera/microphone"
        );
        resetCallResources();
        setGroupCallState("idle");
      }
    },
    [
      acquireLocalMedia,
      currentUserId,
      loadIceServers,
      resetCallResources,
      startDurationTimer,
    ]
  );

  // Join an existing ongoing group call
  const joinGroupCall = useCallback(
    async (input: { callId?: string; conversationId?: string }) => {
      if (!currentUserId) return;
      if (
        groupCallStateRef.current !== "idle" &&
        groupCallStateRef.current !== "ringing"
      ) {
        return;
      }

      setCallError(null);
      setEndReason(null);
      setIncomingGroupCall(null);
      setGroupCallState("connecting");

      try {
        await loadIceServers();

        const targetCall =
          (input.conversationId &&
            activeCallsByConversation[input.conversationId]) ||
          (incomingGroupCall?.summary.callId === input.callId
            ? incomingGroupCall?.summary
            : undefined);

        const callType: CallType = targetCall?.callType ?? "audio";
        await acquireLocalMedia(callType);

        emitGroupCallJoin(input, async (ack) => {
          if (!ack.ok || !ack.data) {
            setCallError(ack.error || "Failed to join group call");
            resetCallResources();
            setGroupCallState("idle");
            return;
          }

          const { summary, existingParticipants } = ack.data;
          setActiveGroupCall(summary);
          setParticipants(summary.participants);
          setActiveCallsByConversation((prev) => ({
            ...prev,
            [summary.conversationId]: summary,
          }));
          setGroupCallState("connected");
          startDurationTimer();

          // Create offers to all existing participants
          for (const peer of existingParticipants) {
            if (peer.userId === currentUserId) continue;
            const pc = createPeerConnectionForUser(peer.userId, summary.callId);
            try {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              emitGroupCallOffer(summary.callId, peer.userId, offer);
            } catch {
              // Ignore single peer offer error
            }
          }

          emitGroupCallParticipantUpdate(summary.callId, {
            connectionStatus: "connected",
          });
        });
      } catch (err) {
        setCallError(
          err instanceof Error ? err.message : "Failed to access media devices"
        );
        resetCallResources();
        setGroupCallState("idle");
      }
    },
    [
      acquireLocalMedia,
      activeCallsByConversation,
      createPeerConnectionForUser,
      currentUserId,
      incomingGroupCall,
      loadIceServers,
      resetCallResources,
      startDurationTimer,
    ]
  );

  const declineIncomingGroupCall = useCallback(() => {
    setIncomingGroupCall(null);
    if (groupCallStateRef.current === "ringing") {
      setGroupCallState("idle");
    }
  }, []);

  const leaveGroupCall = useCallback(() => {
    const call = activeGroupCallRef.current;
    if (!call) {
      resetCallResources();
      setGroupCallState("idle");
      return;
    }

    emitGroupCallLeave(call.callId);
    scheduleEndedReset("Left group call");
  }, [resetCallResources, scheduleEndedReset]);

  const endGroupCallForAll = useCallback(() => {
    const call = activeGroupCallRef.current;
    if (!call) return;

    emitGroupCallEnd(call.callId, (ack) => {
      if (!ack.ok) {
        setCallError(ack.error || "Only host can end call for everyone");
        return;
      }
      scheduleEndedReset("Call ended");
    });
  }, [scheduleEndedReset]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    const call = activeGroupCallRef.current;
    if (!stream) return;

    const nextMuted = !isMutedRef.current;
    for (const track of stream.getAudioTracks()) {
      track.enabled = !nextMuted;
    }
    setIsMuted(nextMuted);

    if (call) {
      emitGroupCallMute(call.callId, nextMuted);
      setParticipants((prev) =>
        prev.map((p) =>
          p.userId === currentUserId ? { ...p, isMuted: nextMuted } : p
        )
      );
    }
  }, [currentUserId]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    const call = activeGroupCallRef.current;
    if (!stream) return;

    const nextCameraOff = !isCameraOffRef.current;
    for (const track of stream.getVideoTracks()) {
      track.enabled = !nextCameraOff;
    }
    setIsCameraOff(nextCameraOff);

    if (call) {
      emitGroupCallCamera(call.callId, nextCameraOff);
      setParticipants((prev) =>
        prev.map((p) =>
          p.userId === currentUserId ? { ...p, isCameraOff: nextCameraOff } : p
        )
      );
    }
  }, [currentUserId]);

  const switchCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const call = activeGroupCallRef.current;
    if (!stream || call?.callType !== "video") return;
    if (isSwitchingCameraRef.current) return;

    isSwitchingCameraRef.current = true;
    setIsSwitchingCamera(true);
    setCallError(null);

    try {
      const peerConnections = Array.from(peerConnectionsRef.current.values());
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

      const caps = detectCameraCapabilities(result.newVideoTrack);
      const nextMax = getGroupMaxProfileLevel(
        getMaxSupportedProfileLevel(caps),
        Math.max(1, peerConnections.length)
      );
      cameraMaxLevelRef.current = nextMax;
      if (qualityControllerRef.current) {
        qualityControllerRef.current.setMaxSupportedLevel(nextMax);
      }
    } catch (err) {
      setCallError(
        err instanceof Error ? err.message : "Failed to switch camera"
      );
    } finally {
      isSwitchingCameraRef.current = false;
      setIsSwitchingCamera(false);
    }
  }, [facingMode]);

  const clearCallError = useCallback(() => setCallError(null), []);

  // Socket event listeners for group calling
  useEffect(() => {
    if (!currentUserId) return;
    const socket = getSocket();

    const handleIncoming = (payload: GroupCallIncomingPayload) => {
      setActiveCallsByConversation((prev) => ({
        ...prev,
        [payload.summary.conversationId]: payload.summary,
      }));
      if (groupCallStateRef.current === "idle") {
        setIncomingGroupCall(payload);
        setGroupCallState("ringing");
      }
    };

    const handleParticipantJoined = (
      payload: GroupCallParticipantJoinedPayload
    ) => {
      setActiveCallsByConversation((prev) => ({
        ...prev,
        [payload.conversationId]: payload.summary,
      }));
      if (activeGroupCallRef.current?.callId === payload.callId) {
        setActiveGroupCall(payload.summary);
        setParticipants(payload.summary.participants);
      }
    };

    const handleParticipantLeft = (payload: GroupCallParticipantLeftPayload) => {
      setActiveCallsByConversation((prev) => {
        const next = { ...prev };
        if (payload.summary) {
          next[payload.conversationId] = payload.summary;
        } else {
          delete next[payload.conversationId];
        }
        return next;
      });

      if (activeGroupCallRef.current?.callId === payload.callId) {
        const pc = peerConnectionsRef.current.get(payload.userId);
        if (pc) {
          pc.close();
          peerConnectionsRef.current.delete(payload.userId);
        }
        pendingIceByUserRef.current.delete(payload.userId);
        setRemoteStreams((prev) => {
          const next = { ...prev };
          delete next[payload.userId];
          return next;
        });
        setParticipants(payload.participants);
      }
    };

    const handleParticipantUpdate = (
      payload: GroupCallParticipantUpdatePayload
    ) => {
      setActiveCallsByConversation((prev) => {
        const next = { ...prev };
        if (payload.summary) {
          next[payload.conversationId] = payload.summary;
        } else {
          delete next[payload.conversationId];
        }
        return next;
      });

      if (
        activeGroupCallRef.current?.callId === payload.callId &&
        payload.summary
      ) {
        setActiveGroupCall(payload.summary);
        setParticipants(payload.summary.participants);
      }
    };

    const handleOffer = async (payload: GroupCallRelaySdpPayload) => {
      if (activeGroupCallRef.current?.callId !== payload.callId) return;

      const pc = createPeerConnectionForUser(payload.fromUserId, payload.callId);
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await flushPendingIceCandidates(payload.fromUserId, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        emitGroupCallAnswer(payload.callId, payload.fromUserId, answer);
      } catch {
        // Ignore transient SDP error
      }
    };

    const handleAnswer = async (payload: GroupCallRelaySdpPayload) => {
      if (activeGroupCallRef.current?.callId !== payload.callId) return;
      const pc = peerConnectionsRef.current.get(payload.fromUserId);
      if (!pc) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await flushPendingIceCandidates(payload.fromUserId, pc);
      } catch {
        // Ignore transient SDP error
      }
    };

    const handleIceCandidate = async (payload: GroupCallRelayIcePayload) => {
      if (activeGroupCallRef.current?.callId !== payload.callId) return;
      const pc = peerConnectionsRef.current.get(payload.fromUserId);
      if (!pc || !pc.remoteDescription) {
        const queued = pendingIceByUserRef.current.get(payload.fromUserId) ?? [];
        queued.push(payload.candidate);
        pendingIceByUserRef.current.set(payload.fromUserId, queued);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      } catch {
        // Ignore stale ICE candidate
      }
    };

    const handleMute = (payload: GroupCallMediaTogglePayload) => {
      if (activeGroupCallRef.current?.callId !== payload.callId) return;
      setParticipants((prev) =>
        prev.map((p) =>
          p.userId === payload.userId
            ? { ...p, isMuted: Boolean(payload.isMuted) }
            : p
        )
      );
    };

    const handleCamera = (payload: GroupCallMediaTogglePayload) => {
      if (activeGroupCallRef.current?.callId !== payload.callId) return;
      setParticipants((prev) =>
        prev.map((p) =>
          p.userId === payload.userId
            ? { ...p, isCameraOff: Boolean(payload.isCameraOff) }
            : p
        )
      );
    };

    const handleCallEnd = (payload: GroupCallEndedPayload) => {
      setActiveCallsByConversation((prev) => {
        const next = { ...prev };
        delete next[payload.conversationId];
        return next;
      });
      if (incomingGroupCall?.summary.callId === payload.callId) {
        setIncomingGroupCall(null);
        if (groupCallStateRef.current === "ringing") {
          setGroupCallState("idle");
        }
      }
      if (payload.call && onCallRecordFinalizedRef.current) {
        onCallRecordFinalizedRef.current(payload.call);
      }
      if (activeGroupCallRef.current?.callId === payload.callId) {
        scheduleEndedReset("Group call ended");
      }
    };

    socket.on(SOCKET_EVENTS.GROUP_CALL_INCOMING, handleIncoming);
    socket.on(
      SOCKET_EVENTS.GROUP_CALL_PARTICIPANT_JOINED,
      handleParticipantJoined
    );
    socket.on(SOCKET_EVENTS.GROUP_CALL_PARTICIPANT_LEFT, handleParticipantLeft);
    socket.on(
      SOCKET_EVENTS.GROUP_CALL_PARTICIPANT_UPDATE,
      handleParticipantUpdate
    );
    socket.on(SOCKET_EVENTS.GROUP_CALL_OFFER, handleOffer);
    socket.on(SOCKET_EVENTS.GROUP_CALL_ANSWER, handleAnswer);
    socket.on(SOCKET_EVENTS.GROUP_CALL_ICE_CANDIDATE, handleIceCandidate);
    socket.on(SOCKET_EVENTS.GROUP_CALL_MUTE, handleMute);
    socket.on(SOCKET_EVENTS.GROUP_CALL_CAMERA, handleCamera);
    socket.on(SOCKET_EVENTS.GROUP_CALL_END, handleCallEnd);

    return () => {
      socket.off(SOCKET_EVENTS.GROUP_CALL_INCOMING, handleIncoming);
      socket.off(
        SOCKET_EVENTS.GROUP_CALL_PARTICIPANT_JOINED,
        handleParticipantJoined
      );
      socket.off(
        SOCKET_EVENTS.GROUP_CALL_PARTICIPANT_LEFT,
        handleParticipantLeft
      );
      socket.off(
        SOCKET_EVENTS.GROUP_CALL_PARTICIPANT_UPDATE,
        handleParticipantUpdate
      );
      socket.off(SOCKET_EVENTS.GROUP_CALL_OFFER, handleOffer);
      socket.off(SOCKET_EVENTS.GROUP_CALL_ANSWER, handleAnswer);
      socket.off(SOCKET_EVENTS.GROUP_CALL_ICE_CANDIDATE, handleIceCandidate);
      socket.off(SOCKET_EVENTS.GROUP_CALL_MUTE, handleMute);
      socket.off(SOCKET_EVENTS.GROUP_CALL_CAMERA, handleCamera);
      socket.off(SOCKET_EVENTS.GROUP_CALL_END, handleCallEnd);
    };
  }, [
    createPeerConnectionForUser,
    currentUserId,
    flushPendingIceCandidates,
    incomingGroupCall?.summary.callId,
    scheduleEndedReset,
  ]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      resetCallResources();
    };
  }, [resetCallResources]);

  return {
    groupCallState,
    activeGroupCall,
    incomingGroupCall,
    activeCallsByConversation,
    participants,
    remoteStreams,
    speakingUsers,
    localStream,
    isMuted,
    isCameraOff,
    facingMode,
    isSwitchingCamera,
    elapsedSeconds,
    callError,
    endReason,
    videoQuality,
    audioOutputDevices,
    selectedAudioOutputId,
    setSelectedAudioOutputId,
    startGroupCall,
    joinGroupCall,
    declineIncomingGroupCall,
    leaveGroupCall,
    endGroupCallForAll,
    toggleMute,
    toggleCamera,
    switchCamera,
    clearCallError,
  };
}
