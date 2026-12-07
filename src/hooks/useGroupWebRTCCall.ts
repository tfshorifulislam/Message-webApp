"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ConnectionQuality,
  ConnectionState,
  ExternalE2EEKeyProvider,
  isE2EESupported,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type LocalVideoTrack,
  type Participant,
  type RemoteTrackPublication,
} from "livekit-client";
import { getActiveGroupCalls } from "@/lib/api";
import {
  emitGroupCallEnd,
  emitGroupCallJoin,
  emitGroupCallLeave,
  emitGroupCallStart,
  getSocket,
  SOCKET_EVENTS,
  type GroupCallEndedPayload,
  type GroupCallIncomingPayload,
  type GroupCallParticipantLeftPayload,
  type GroupCallParticipantUpdatePayload,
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
  getProfileByLevel,
  type VideoQualityProfile,
} from "@/lib/webrtc/adaptiveQuality";
import {
  applyPreferredRemoteVideoQuality,
  buildLiveKitRoomOptions,
} from "@/lib/webrtc/livekitConfig";
import {
  collectRoomMediaStats,
  type CallMediaStatsSnapshot,
} from "@/lib/webrtc/callStats";
import {
  haveAudioLevelsChanged,
  readRoomAudioLevels,
} from "@/lib/webrtc/voiceActivity";
import { ringtoneController } from "@/lib/webrtc/ringtone";
import { resolveGroupRingtoneMode } from "@/lib/conversationMute";

type UseGroupWebRTCCallOptions = {
  currentUserId: string | null;
  onCallRecordFinalized?: (call: CallRecord) => void;
  mutedConversationIds?: ReadonlySet<string>;
};

function parseParticipantMetadata(participant: Participant): {
  userId: string;
  name: string;
  username: string;
  avatarUrl: string | null;
} {
  try {
    if (participant.metadata) {
      const parsed = JSON.parse(participant.metadata) as {
        userId?: string;
        name?: string;
        username?: string;
        avatarUrl?: string | null;
      };
      return {
        userId: parsed.userId || participant.identity,
        name: parsed.name || participant.name || "Member",
        username: parsed.username || "",
        avatarUrl: parsed.avatarUrl ?? null,
      };
    }
  } catch {
    // Ignore malformed metadata
  }
  return {
    userId: participant.identity,
    name: participant.name || "Member",
    username: "",
    avatarUrl: null,
  };
}

function qualityToProfile(quality: ConnectionQuality): VideoQualityProfile {
  switch (quality) {
    case ConnectionQuality.Excellent:
      return getProfileByLevel("very_good");
    case ConnectionQuality.Good:
      return getProfileByLevel("good");
    case ConnectionQuality.Poor:
      return getProfileByLevel("weak");
    case ConnectionQuality.Lost:
      return getProfileByLevel("critical");
    default:
      return getProfileByLevel("good");
  }
}

function isOverconstrainedError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: string }).name || "";
  return name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError";
}

export function useGroupWebRTCCall({
  currentUserId,
  onCallRecordFinalized,
  mutedConversationIds,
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
  const [audioLevels, setAudioLevels] = useState<Record<string, number>>({});
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isIncomingVideoDisabled, setIsIncomingVideoDisabled] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [isSwitchingCamera, setIsSwitchingCamera] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);
  const [endReason, setEndReason] = useState<string | null>(null);
  const [videoQuality, setVideoQuality] = useState<VideoQualityProfile>(() =>
    getProfileByLevel("excellent")
  );
  const [callStats, setCallStats] = useState<CallMediaStatsSnapshot | null>(
    null
  );
  const [audioOutputDevices, setAudioOutputDevices] = useState<MediaDeviceInfo[]>(
    []
  );
  const [selectedAudioOutputId, setSelectedAudioOutputId] =
    useState<string>("default");

  const roomRef = useRef<Room | null>(null);
  const activeGroupCallRef = useRef<ActiveGroupCallSummary | null>(null);
  const groupCallStateRef = useRef<GroupCallUiState>("idle");
  const isMutedRef = useRef(false);
  const isCameraOffRef = useRef(false);
  const isIncomingVideoDisabledRef = useRef(false);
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
    isIncomingVideoDisabledRef.current = isIncomingVideoDisabled;
  }, [isIncomingVideoDisabled]);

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

  const syncFromRoom = useCallback((room: Room) => {
    const allParticipants: Participant[] = [
      room.localParticipant,
      ...Array.from(room.remoteParticipants.values()),
    ];

    const isReconnecting = room.state === ConnectionState.Reconnecting;

    const nextParticipants: GroupCallParticipant[] = allParticipants.map((p) => {
      const meta = parseParticipantMetadata(p);
      const connectionStatus: GroupCallConnectionStatus = isReconnecting
        ? "reconnecting"
        : p.connectionQuality === ConnectionQuality.Lost
          ? "reconnecting"
          : "connected";

      return {
        userId: meta.userId,
        name: meta.name,
        username: meta.username,
        avatarUrl: meta.avatarUrl,
        isMuted: !p.isMicrophoneEnabled,
        isCameraOff: !p.isCameraEnabled,
        isSpeaking: p.isSpeaking,
        connectionStatus,
        joinedAt: new Date().toISOString(),
      };
    });

    setParticipants(nextParticipants);

    const nextSpeaking: Record<string, boolean> = {};
    for (const p of allParticipants) {
      nextSpeaking[p.identity] = p.isSpeaking;
    }
    setSpeakingUsers(nextSpeaking);

    // Build local MediaStream
    const localTracks: MediaStreamTrack[] = [];
    for (const pub of room.localParticipant.trackPublications.values()) {
      if (pub.track?.mediaStreamTrack) {
        localTracks.push(pub.track.mediaStreamTrack);
      }
    }
    setLocalStream(localTracks.length > 0 ? new MediaStream(localTracks) : null);

    // Build remote MediaStreams per participant
    const nextRemoteStreams: Record<string, MediaStream> = {};
    for (const rp of room.remoteParticipants.values()) {
      const tracks: MediaStreamTrack[] = [];
      for (const pub of rp.trackPublications.values()) {
        if (pub.isSubscribed && pub.track?.mediaStreamTrack) {
          tracks.push(pub.track.mediaStreamTrack);
        }
      }
      if (tracks.length > 0) {
        nextRemoteStreams[rp.identity] = new MediaStream(tracks);
      }
    }
    setRemoteStreams(nextRemoteStreams);
  }, []);

  const disconnectRoom = useCallback(async () => {
    const room = roomRef.current;
    roomRef.current = null;
    if (room) {
      room.removeAllListeners();
      try {
        await room.disconnect();
      } catch {
        // Ignore disconnect error
      }
    }
  }, []);

  const resetCallResources = useCallback(() => {
    ringtoneController.setSourceState("group", "none");
    clearTimers();
    void disconnectRoom();
    setLocalStream(null);
    setRemoteStreams({});
    setParticipants([]);
    setCallStats(null);
    lastStatsRef.current = null;
    setSpeakingUsers({});
    setAudioLevels({});
    setIsMuted(false);
    setIsCameraOff(false);
    setIsIncomingVideoDisabled(false);
    setFacingMode("user");
    setIsSwitchingCamera(false);
    isSwitchingCameraRef.current = false;
    setElapsedSeconds(0);
  }, [clearTimers, disconnectRoom]);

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

  // Fetch initial active group calls & audio output devices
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

    if (
      typeof navigator !== "undefined" &&
      navigator.mediaDevices?.enumerateDevices
    ) {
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

  const startDurationTimer = useCallback(() => {
    if (durationTimerRef.current) return;
    setElapsedSeconds(0);
    durationTimerRef.current = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
  }, []);

  const connectToLiveKitRoom = useCallback(
    async (input: {
      livekitUrl: string;
      token: string;
      callType: CallType;
      summary: ActiveGroupCallSummary;
    }) => {
      const cleanUrl = input.livekitUrl?.trim();
      const cleanToken = input.token?.trim();
      if (!cleanUrl || (!cleanUrl.startsWith("wss://") && !cleanUrl.startsWith("ws://"))) {
        throw new Error("Invalid LiveKit server URL received from backend");
      }
      if (!cleanToken || cleanToken.split(".").length !== 3) {
        throw new Error("Invalid LiveKit access token received from backend");
      }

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
          await keyProvider.setKey(input.summary.callId);
          e2eeOptions = { keyProvider, worker };
        } catch {
          e2eeOptions = undefined;
        }
      }

      const room = new Room(
        buildLiveKitRoomOptions({
          cameraFacing: "user",
          isGroup: true,
          e2eeOptions,
        })
      );

      roomRef.current = room;

      const applyRemoteQualities = () => {
        const remoteCount = room.remoteParticipants.size;
        for (const rp of room.remoteParticipants.values()) {
          for (const pub of rp.trackPublications.values()) {
            applyPreferredRemoteVideoQuality(pub, remoteCount);
          }
        }
      };

      const handleSync = () => syncFromRoom(room);

      room.on(RoomEvent.ParticipantConnected, () => {
        applyRemoteQualities();
        handleSync();
      });
      room.on(RoomEvent.ParticipantDisconnected, () => {
        applyRemoteQualities();
        handleSync();
      });
      room.on(RoomEvent.TrackSubscribed, (_track, pub) => {
        applyPreferredRemoteVideoQuality(pub, room.remoteParticipants.size);
        handleSync();
      });
      room.on(RoomEvent.TrackUnsubscribed, handleSync);
      room.on(RoomEvent.TrackMuted, handleSync);
      room.on(RoomEvent.TrackUnmuted, handleSync);
      room.on(RoomEvent.LocalTrackPublished, handleSync);
      room.on(RoomEvent.LocalTrackUnpublished, handleSync);
      const syncAudioLevels = () => {
        const nextLevels = readRoomAudioLevels(room);
        setAudioLevels((prev) =>
          haveAudioLevelsChanged(prev, nextLevels) ? nextLevels : prev
        );
      };

      room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        const nextSpeaking: Record<string, boolean> = {};
        for (const sp of speakers) {
          nextSpeaking[sp.identity] = true;
        }
        setSpeakingUsers(nextSpeaking);
        syncAudioLevels();
        handleSync();
      });

      if (audioLevelTimerRef.current) {
        clearInterval(audioLevelTimerRef.current);
      }
      audioLevelTimerRef.current = setInterval(syncAudioLevels, 80);

      if (statsTimerRef.current) {
        clearInterval(statsTimerRef.current);
      }
      lastStatsRef.current = null;
      setCallStats(null);
      statsTimerRef.current = setInterval(() => {
        void collectRoomMediaStats(room, lastStatsRef.current).then((snap) => {
          if (!snap) return;
          lastStatsRef.current = snap;
          setCallStats(snap);
        });
      }, 2000);

      room.on(
        RoomEvent.TrackPublished,
        (pub: RemoteTrackPublication) => {
          if (
            isIncomingVideoDisabledRef.current &&
            pub.kind === Track.Kind.Video
          ) {
            void pub.setSubscribed(false);
          }
        }
      );

      room.on(
        RoomEvent.ConnectionQualityChanged,
        (quality: ConnectionQuality, participant: Participant) => {
          if (participant.identity !== room.localParticipant.identity) return;
          const profile = qualityToProfile(quality);
          setVideoQuality(profile);

          // Audio-first fallback only when connection is critically lost,
          // allowing simulcast/BWE to adapt smoothly on transient dips.
          if (
            quality === ConnectionQuality.Lost &&
            input.callType === "video" &&
            !isCameraOffRef.current
          ) {
            void room.localParticipant.setCameraEnabled(false).then(() => {
              setIsCameraOff(true);
              setCallError(
                "Weak connection detected — camera paused to prioritize audio"
              );
              handleSync();
            });
          }
        }
      );

      room.on(RoomEvent.Reconnecting, () => {
        setGroupCallState("connecting");
        handleSync();
      });

      room.on(RoomEvent.Reconnected, () => {
        setGroupCallState("connected");
        handleSync();
      });

      room.on(RoomEvent.Disconnected, () => {
        if (
          groupCallStateRef.current !== "ended" &&
          groupCallStateRef.current !== "idle"
        ) {
          scheduleEndedReset("Disconnected from group call");
        }
      });

      await room.connect(cleanUrl, cleanToken);

      // Enable microphone
      await room.localParticipant.setMicrophoneEnabled(true);
      setIsMuted(false);

      // Enable camera for video calls (gracefully handle camera permission denial)
      if (input.callType === "video") {
        try {
          await room.localParticipant.setCameraEnabled(true, {
            facingMode: "user",
            resolution: VideoPresets.h1080.resolution,
          });
          setIsCameraOff(false);
        } catch (camErr) {
          setIsCameraOff(true);
          setCallError(
            camErr instanceof Error
              ? `Camera unavailable (${camErr.message}). Joined with audio only.`
              : "Camera permission denied. Joined with audio only."
          );
        }
      } else {
        setIsCameraOff(true);
      }

      setActiveGroupCall(input.summary);
      setGroupCallState("connected");
      startDurationTimer();
      syncFromRoom(room);
    },
    [disconnectRoom, scheduleEndedReset, startDurationTimer, syncFromRoom]
  );

  const startGroupCall = useCallback(
    async (conversationId: string, callType: CallType) => {
      if (!currentUserId || groupCallStateRef.current !== "idle") return;

      ringtoneController.unlock();
      ringtoneController.setSourceState("group", "none");
      setCallError(null);
      setEndReason(null);
      setGroupCallState("connecting");

      emitGroupCallStart({ conversationId, callType }, (ack) => {
        if (!ack.ok || !ack.data) {
          setCallError(ack.error || "Failed to start group call");
          setGroupCallState("idle");
          return;
        }

        const { summary, token, livekitUrl } = ack.data;
        setActiveCallsByConversation((prev) => ({
          ...prev,
          [conversationId]: summary,
        }));

        void connectToLiveKitRoom({
          livekitUrl,
          token,
          callType,
          summary,
        }).catch((err) => {
          setCallError(
            err instanceof Error ? err.message : "Failed to connect to LiveKit"
          );
          emitGroupCallLeave(summary.callId);
          resetCallResources();
          setGroupCallState("idle");
        });
      });
    },
    [connectToLiveKitRoom, currentUserId, resetCallResources]
  );

  const joinGroupCall = useCallback(
    async (input: { callId?: string; conversationId?: string }) => {
      if (!currentUserId) return;
      if (
        groupCallStateRef.current !== "idle" &&
        groupCallStateRef.current !== "ringing"
      ) {
        return;
      }

      ringtoneController.unlock();
      ringtoneController.setSourceState("group", "none");
      setCallError(null);
      setEndReason(null);
      setIncomingGroupCall(null);
      setGroupCallState("connecting");

      emitGroupCallJoin(input, (ack) => {
        if (!ack.ok || !ack.data) {
          setCallError(ack.error || "Failed to join group call");
          setGroupCallState("idle");
          return;
        }

        const { summary, token, livekitUrl } = ack.data;
        setActiveCallsByConversation((prev) => ({
          ...prev,
          [summary.conversationId]: summary,
        }));

        void connectToLiveKitRoom({
          livekitUrl,
          token,
          callType: summary.callType,
          summary,
        }).catch((err) => {
          setCallError(
            err instanceof Error ? err.message : "Failed to connect to LiveKit"
          );
          emitGroupCallLeave(summary.callId);
          resetCallResources();
          setGroupCallState("idle");
        });
      });
    },
    [connectToLiveKitRoom, currentUserId, resetCallResources]
  );

  const declineIncomingGroupCall = useCallback(() => {
    ringtoneController.unlock();
    ringtoneController.setSourceState("group", "none");
    setIncomingGroupCall(null);
    if (groupCallStateRef.current === "ringing") {
      setGroupCallState("idle");
    }
  }, []);

  const leaveGroupCall = useCallback(() => {
    const call = activeGroupCallRef.current;
    if (call) {
      emitGroupCallLeave(call.callId);
    }
    scheduleEndedReset("Left group call");
  }, [scheduleEndedReset]);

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

  const toggleMute = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const nextMuted = !isMutedRef.current;
    await room.localParticipant.setMicrophoneEnabled(!nextMuted);
    setIsMuted(nextMuted);
    syncFromRoom(room);
  }, [syncFromRoom]);

  const toggleCamera = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const nextCameraOff = !isCameraOffRef.current;
    try {
      await room.localParticipant.setCameraEnabled(!nextCameraOff);
      setIsCameraOff(nextCameraOff);
      syncFromRoom(room);
    } catch (err) {
      setCallError(
        err instanceof Error ? err.message : "Could not toggle camera"
      );
    }
  }, [syncFromRoom]);

  const toggleIncomingVideo = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const nextDisabled = !isIncomingVideoDisabledRef.current;
    setIsIncomingVideoDisabled(nextDisabled);

    for (const rp of room.remoteParticipants.values()) {
      for (const pub of rp.videoTrackPublications.values()) {
        await pub.setSubscribed(!nextDisabled);
      }
    }
    syncFromRoom(room);
  }, [syncFromRoom]);

  const switchCamera = useCallback(async () => {
    const room = roomRef.current;
    const call = activeGroupCallRef.current;
    if (!room || call?.callType !== "video") return;
    if (isSwitchingCameraRef.current) return;

    const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
    const videoTrack = pub?.track as LocalVideoTrack | undefined;
    if (!videoTrack) {
      setCallError("Camera track is not active");
      return;
    }

    const nextFacing: "user" | "environment" =
      facingMode === "user" ? "environment" : "user";

    isSwitchingCameraRef.current = true;
    setIsSwitchingCamera(true);
    setCallError(null);

    try {
      try {
        await videoTrack.restartTrack({
          facingMode: nextFacing,
          resolution: VideoPresets.h1080.resolution,
        });
      } catch (err) {
        if (!isOverconstrainedError(err)) {
          throw err;
        }
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter((d) => d.kind === "videoinput");
        const currentDeviceId =
          videoTrack.mediaStreamTrack.getSettings?.().deviceId;
        const alternate = videoDevices.find(
          (d) => d.deviceId && d.deviceId !== currentDeviceId
        );
        if (!alternate) {
          throw new Error(
            nextFacing === "environment"
              ? "Back camera is not available on this device"
              : "Front camera is not available on this device"
          );
        }
        await videoTrack.restartTrack({
          deviceId: alternate.deviceId,
          resolution: VideoPresets.h1080.resolution,
        });
      }

      setFacingMode(nextFacing);
      syncFromRoom(room);
    } catch (err) {
      setCallError(
        err instanceof Error ? err.message : "Failed to switch camera"
      );
    } finally {
      isSwitchingCameraRef.current = false;
      setIsSwitchingCamera(false);
    }
  }, [facingMode, syncFromRoom]);

  const clearCallError = useCallback(() => setCallError(null), []);

  // Application-level Socket.IO listeners for group call notifications & room state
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
    socket.on(SOCKET_EVENTS.GROUP_CALL_PARTICIPANT_LEFT, handleParticipantLeft);
    socket.on(
      SOCKET_EVENTS.GROUP_CALL_PARTICIPANT_UPDATE,
      handleParticipantUpdate
    );
    socket.on(SOCKET_EVENTS.GROUP_CALL_END, handleCallEnd);

    return () => {
      socket.off(SOCKET_EVENTS.GROUP_CALL_INCOMING, handleIncoming);
      socket.off(
        SOCKET_EVENTS.GROUP_CALL_PARTICIPANT_LEFT,
        handleParticipantLeft
      );
      socket.off(
        SOCKET_EVENTS.GROUP_CALL_PARTICIPANT_UPDATE,
        handleParticipantUpdate
      );
      socket.off(SOCKET_EVENTS.GROUP_CALL_END, handleCallEnd);
    };
  }, [currentUserId, incomingGroupCall?.summary.callId, scheduleEndedReset]);

  useEffect(() => {
    ringtoneController.attachPassiveUnlock();
  }, []);

  useEffect(() => {
    ringtoneController.setSourceState(
      "group",
      resolveGroupRingtoneMode({
        groupCallState,
        conversationId: incomingGroupCall?.summary.conversationId,
        mutedConversationIds,
      })
    );
  }, [
    groupCallState,
    incomingGroupCall?.summary.conversationId,
    mutedConversationIds,
  ]);

  useEffect(() => {
    return () => {
      ringtoneController.setSourceState("group", "none");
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
    audioLevels,
    localStream,
    isMuted,
    isCameraOff,
    isIncomingVideoDisabled,
    facingMode,
    isSwitchingCamera,
    elapsedSeconds,
    callError,
    endReason,
    videoQuality,
    callStats,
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
    toggleIncomingVideo,
    switchCamera,
    clearCallError,
  };
}
