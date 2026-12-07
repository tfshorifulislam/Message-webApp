import {
  VideoPresets,
  VideoQuality,
  type ExternalE2EEKeyProvider,
  type RemoteTrackPublication,
  type RoomOptions,
  Track,
} from "livekit-client";

export const HD_VIDEO_CAPTURE_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 1920 },
  height: { ideal: 1080 },
  frameRate: { ideal: 30, max: 30 },
};

export const HD_AUDIO_CAPTURE_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
  sampleRate: 48_000,
};

export function buildLiveKitRoomOptions(input: {
  cameraFacing: "user" | "environment";
  isGroup: boolean;
  e2eeOptions?: { keyProvider: ExternalE2EEKeyProvider; worker: Worker };
}): RoomOptions {
  return {
    // Callink attaches MediaStreams via <video>.srcObject rather than track.attach(el).
    // Keeping adaptiveStream off prevents LiveKit from assuming 0 attached elements
    // and throttling remote video to 180p/360p; SFU TWCC/BWE still adapts simulcast layers.
    adaptiveStream: false,
    dynacast: true,
    stopLocalTrackOnUnpublish: true,
    disconnectOnPageLeave: true,
    ...(input.e2eeOptions ? { e2ee: input.e2eeOptions } : {}),
    audioCaptureDefaults: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
      sampleRate: 48_000,
    },
    videoCaptureDefaults: {
      facingMode: input.cameraFacing,
      resolution: VideoPresets.h1080.resolution,
    },
    publishDefaults: {
      simulcast: true,
      // livekit-client's computeVideoEncodings uses the first two entries of
      // videoSimulcastLayers as (q, h) and the captured resolution as (f).
      // For 1:1 calls, [h540, h720] yields 540p / 720p / 1080p (never 180p/360p).
      // For group calls, [h360, h720] yields 360p / 720p / 1080p.
      videoSimulcastLayers: input.isGroup
        ? [VideoPresets.h360, VideoPresets.h720]
        : [VideoPresets.h540, VideoPresets.h720],
      videoEncoding: {
        maxBitrate: input.isGroup ? 2_500_000 : 3_200_000,
        maxFramerate: 30,
      },
      // Use "balanced" so WebRTC does not aggressively slash 1080p down to 360p
      // on minor CPU/bandwidth fluctuations (which "maintain-framerate" does).
      degradationPreference: "balanced",
      audioPreset: {
        maxBitrate: 64_000,
        priority: "high",
      },
      dtx: true,
      red: true,
    },
  };
}

export function applyPreferredRemoteVideoQuality(
  publication: RemoteTrackPublication,
  remoteParticipantCount = 1
): void {
  if (publication.kind !== Track.Kind.Video || !publication.isSubscribed) {
    return;
  }
  const targetQuality =
    remoteParticipantCount > 4 ? VideoQuality.MEDIUM : VideoQuality.HIGH;
  try {
    publication.setVideoQuality(targetQuality);
    publication.setVideoFPS(30);
  } catch {
    // Ignore if publication is not ready or unsubscribed
  }
}
