export type VideoQualityLevel =
  | "excellent"
  | "very_good"
  | "good"
  | "medium"
  | "weak"
  | "critical";

export interface VideoQualityProfile {
  level: VideoQualityLevel;
  label: string;
  width: number;
  height: number;
  fps: number;
  maxBitrateBps: number;
  minAvailableBandwidthBps: number;
}

export const VIDEO_QUALITY_PROFILES: ReadonlyArray<VideoQualityProfile> = [
  {
    level: "excellent",
    label: "1080p",
    width: 1920,
    height: 1080,
    fps: 30,
    maxBitrateBps: 2_500_000,
    minAvailableBandwidthBps: 2_200_000,
  },
  {
    level: "very_good",
    label: "720p",
    width: 1280,
    height: 720,
    fps: 30,
    maxBitrateBps: 1_200_000,
    minAvailableBandwidthBps: 1_000_000,
  },
  {
    level: "good",
    label: "480p",
    width: 854,
    height: 480,
    fps: 30,
    maxBitrateBps: 600_000,
    minAvailableBandwidthBps: 500_000,
  },
  {
    level: "medium",
    label: "360p",
    width: 640,
    height: 360,
    fps: 24,
    maxBitrateBps: 350_000,
    minAvailableBandwidthBps: 280_000,
  },
  {
    level: "weak",
    label: "180p",
    width: 320,
    height: 180,
    fps: 15,
    maxBitrateBps: 150_000,
    minAvailableBandwidthBps: 100_000,
  },
  {
    level: "critical",
    label: "Audio Only",
    width: 0,
    height: 0,
    fps: 0,
    maxBitrateBps: 0,
    minAvailableBandwidthBps: 0,
  },
];

export function getProfileByLevel(level: VideoQualityLevel): VideoQualityProfile {
  return (
    VIDEO_QUALITY_PROFILES.find((p) => p.level === level) ??
    VIDEO_QUALITY_PROFILES[1]
  );
}

export function getProfileIndex(level: VideoQualityLevel): number {
  return VIDEO_QUALITY_PROFILES.findIndex((p) => p.level === level);
}

export interface CameraCapabilities {
  maxWidth: number;
  maxHeight: number;
  maxFrameRate: number;
}

export function detectCameraCapabilities(
  track: MediaStreamTrack | null | undefined
): CameraCapabilities {
  if (!track || typeof track.getCapabilities !== "function") {
    return { maxWidth: 1280, maxHeight: 720, maxFrameRate: 30 };
  }

  const caps = track.getCapabilities() as MediaTrackCapabilities & {
    width?: { max?: number };
    height?: { max?: number };
    frameRate?: { max?: number };
  };

  const settings =
    typeof track.getSettings === "function" ? track.getSettings() : {};

  return {
    maxWidth: caps.width?.max ?? settings.width ?? 1280,
    maxHeight: caps.height?.max ?? settings.height ?? 720,
    maxFrameRate: caps.frameRate?.max ?? settings.frameRate ?? 30,
  };
}

export function getMaxSupportedProfileLevel(
  caps: CameraCapabilities
): VideoQualityLevel {
  for (const profile of VIDEO_QUALITY_PROFILES) {
    if (profile.level === "critical") continue;
    if (
      caps.maxWidth >= profile.width &&
      caps.maxHeight >= profile.height &&
      caps.maxFrameRate >= Math.min(profile.fps, 15)
    ) {
      return profile.level;
    }
  }
  return "weak";
}

export interface NetworkMetricsSample {
  packetLossRate: number; // 0..1
  rttMs: number;
  jitterMs: number;
  availableOutgoingBitrateBps: number | null;
}

export interface RawStatsSnapshot {
  packetsSent: number;
  packetsLost: number;
  packetsReceived: number;
}

export function extractNetworkMetricsFromStats(
  report: RTCStatsReport,
  prevSnapshot?: RawStatsSnapshot | null
): { metrics: NetworkMetricsSample; snapshot: RawStatsSnapshot } {
  let rttMs = 0;
  let jitterMs = 0;
  let availableOutgoingBitrateBps: number | null = null;
  let totalPacketsLost = 0;
  let totalPacketsReceived = 0;
  let totalPacketsSent = 0;

  report.forEach((stat) => {
    const s = stat as Record<string, unknown>;
    if (
      s.type === "candidate-pair" &&
      (s.nominated === true || s.state === "succeeded")
    ) {
      if (typeof s.currentRoundTripTime === "number") {
        rttMs = Math.max(rttMs, s.currentRoundTripTime * 1000);
      }
      if (typeof s.availableOutgoingBitrate === "number") {
        availableOutgoingBitrateBps = s.availableOutgoingBitrate;
      }
    }

    if (s.type === "remote-inbound-rtp" && s.kind === "video") {
      if (typeof s.roundTripTime === "number" && rttMs === 0) {
        rttMs = s.roundTripTime * 1000;
      }
      if (typeof s.jitter === "number") {
        jitterMs = Math.max(jitterMs, s.jitter * 1000);
      }
      if (typeof s.packetsLost === "number") {
        totalPacketsLost += Math.max(0, s.packetsLost);
      }
      if (typeof s.packetsReceived === "number") {
        totalPacketsReceived += Math.max(0, s.packetsReceived);
      }
    }

    if (s.type === "outbound-rtp" && s.kind === "video") {
      if (typeof s.packetsSent === "number") {
        totalPacketsSent += Math.max(0, s.packetsSent);
      }
    }

    if (s.type === "inbound-rtp" && s.kind === "video") {
      if (typeof s.jitter === "number" && jitterMs === 0) {
        jitterMs = s.jitter * 1000;
      }
      if (typeof s.packetsLost === "number" && totalPacketsLost === 0) {
        totalPacketsLost += Math.max(0, s.packetsLost);
      }
      if (typeof s.packetsReceived === "number" && totalPacketsReceived === 0) {
        totalPacketsReceived += Math.max(0, s.packetsReceived);
      }
    }
  });

  const snapshot: RawStatsSnapshot = {
    packetsSent: totalPacketsSent,
    packetsLost: totalPacketsLost,
    packetsReceived: totalPacketsReceived,
  };

  let packetLossRate = 0;
  if (prevSnapshot) {
    const deltaLost = Math.max(0, totalPacketsLost - prevSnapshot.packetsLost);
    const deltaRecv = Math.max(
      0,
      totalPacketsReceived - prevSnapshot.packetsReceived
    );
    const deltaSent = Math.max(0, totalPacketsSent - prevSnapshot.packetsSent);
    const denominator =
      deltaRecv > 0 ? deltaRecv + deltaLost : deltaSent > 0 ? deltaSent : 0;
    if (denominator > 0) {
      packetLossRate = Math.min(1, deltaLost / denominator);
    }
  } else if (totalPacketsReceived + totalPacketsLost > 0) {
    packetLossRate = Math.min(
      1,
      totalPacketsLost / (totalPacketsReceived + totalPacketsLost)
    );
  }

  return {
    metrics: {
      packetLossRate,
      rttMs,
      jitterMs,
      availableOutgoingBitrateBps,
    },
    snapshot,
  };
}

export function evaluateTargetQualityLevel(
  metrics: NetworkMetricsSample,
  maxSupportedLevel: VideoQualityLevel
): VideoQualityLevel {
  const { packetLossRate, rttMs, jitterMs, availableOutgoingBitrateBps } = metrics;

  let target: VideoQualityLevel = "excellent";

  if (
    packetLossRate >= 0.12 ||
    rttMs >= 600 ||
    jitterMs >= 80 ||
    (availableOutgoingBitrateBps !== null && availableOutgoingBitrateBps < 100_000)
  ) {
    target = "critical";
  } else if (
    packetLossRate >= 0.06 ||
    rttMs >= 400 ||
    jitterMs >= 50 ||
    (availableOutgoingBitrateBps !== null && availableOutgoingBitrateBps < 280_000)
  ) {
    target = "weak";
  } else if (
    packetLossRate >= 0.03 ||
    rttMs >= 260 ||
    jitterMs >= 35 ||
    (availableOutgoingBitrateBps !== null && availableOutgoingBitrateBps < 500_000)
  ) {
    target = "medium";
  } else if (
    packetLossRate >= 0.015 ||
    rttMs >= 170 ||
    jitterMs >= 25 ||
    (availableOutgoingBitrateBps !== null && availableOutgoingBitrateBps < 1_000_000)
  ) {
    target = "good";
  } else if (
    packetLossRate >= 0.005 ||
    rttMs >= 100 ||
    jitterMs >= 15 ||
    (availableOutgoingBitrateBps !== null && availableOutgoingBitrateBps < 2_200_000)
  ) {
    target = "very_good";
  }

  const maxIdx = getProfileIndex(maxSupportedLevel);
  const targetIdx = getProfileIndex(target);
  return targetIdx < maxIdx ? maxSupportedLevel : target;
}

export class AdaptiveQualityController {
  private currentLevel: VideoQualityLevel;
  private maxSupportedLevel: VideoQualityLevel;
  private downgradeStreak = 0;
  private upgradeStreak = 0;
  private lastDowngradeAtMs = 0;

  private readonly downgradeStreakRequired = 2;
  private readonly upgradeStreakRequired = 4;
  private readonly upgradeCooldownMs = 10_000;

  constructor(
    initialLevel: VideoQualityLevel = "very_good",
    maxSupportedLevel: VideoQualityLevel = "excellent"
  ) {
    const maxIdx = getProfileIndex(maxSupportedLevel);
    const initIdx = getProfileIndex(initialLevel);
    this.maxSupportedLevel = maxSupportedLevel;
    this.currentLevel = initIdx < maxIdx ? maxSupportedLevel : initialLevel;
  }

  getCurrentProfile(): VideoQualityProfile {
    return getProfileByLevel(this.currentLevel);
  }

  getMaxSupportedLevel(): VideoQualityLevel {
    return this.maxSupportedLevel;
  }

  setMaxSupportedLevel(level: VideoQualityLevel): void {
    this.maxSupportedLevel = level;
    const maxIdx = getProfileIndex(level);
    if (getProfileIndex(this.currentLevel) < maxIdx) {
      this.currentLevel = level;
    }
  }

  update(
    metrics: NetworkMetricsSample,
    nowMs: number = Date.now()
  ): { changed: boolean; profile: VideoQualityProfile } {
    const desired = evaluateTargetQualityLevel(metrics, this.maxSupportedLevel);
    const currentIdx = getProfileIndex(this.currentLevel);
    const desiredIdx = getProfileIndex(desired);

    if (desiredIdx === currentIdx) {
      this.downgradeStreak = 0;
      this.upgradeStreak = 0;
      return { changed: false, profile: this.getCurrentProfile() };
    }

    // Worse network (higher index = lower quality)
    if (desiredIdx > currentIdx) {
      this.upgradeStreak = 0;
      this.downgradeStreak += 1;

      const isSevere =
        desired === "critical" || metrics.packetLossRate >= 0.1 || metrics.rttMs >= 500;

      if (isSevere || this.downgradeStreak >= this.downgradeStreakRequired) {
        // Step down immediately to critical on severe loss, otherwise step down one or two levels smoothly
        const nextIdx = isSevere
          ? desiredIdx
          : Math.min(desiredIdx, currentIdx + 1);
        this.currentLevel = VIDEO_QUALITY_PROFILES[nextIdx].level;
        this.downgradeStreak = 0;
        this.lastDowngradeAtMs = nowMs;
        return { changed: true, profile: this.getCurrentProfile() };
      }

      return { changed: false, profile: this.getCurrentProfile() };
    }

    // Better network (lower index = higher quality) with hysteresis + cooldown
    this.downgradeStreak = 0;
    if (nowMs - this.lastDowngradeAtMs < this.upgradeCooldownMs) {
      this.upgradeStreak = 0;
      return { changed: false, profile: this.getCurrentProfile() };
    }

    this.upgradeStreak += 1;
    if (this.upgradeStreak >= this.upgradeStreakRequired) {
      const nextIdx = Math.max(getProfileIndex(this.maxSupportedLevel), currentIdx - 1);
      if (nextIdx !== currentIdx) {
        this.currentLevel = VIDEO_QUALITY_PROFILES[nextIdx].level;
        this.upgradeStreak = 0;
        return { changed: true, profile: this.getCurrentProfile() };
      }
    }

    return { changed: false, profile: this.getCurrentProfile() };
  }
}

export async function applyAdaptiveProfileToPeerConnection(
  pc: RTCPeerConnection,
  localStream: MediaStream | null,
  profile: VideoQualityProfile,
  userCameraOff: boolean
): Promise<void> {
  const senders = pc.getSenders();

  // 1. Preserve audio quality as highest priority
  const audioSender = senders.find((s) => s.track?.kind === "audio");
  if (audioSender && typeof audioSender.getParameters === "function") {
    try {
      const audioParams = audioSender.getParameters();
      if (audioParams.encodings && audioParams.encodings.length > 0) {
        const encoding = audioParams.encodings[0] as RTCRtpEncodingParameters & {
          priority?: string;
          networkPriority?: string;
        };
        encoding.active = true;
        encoding.priority = "high";
        encoding.networkPriority = "high";
        await audioSender.setParameters(audioParams);
      }
    } catch {
      // Some browsers restrict modifying audio encoding priority dynamically
    }
  }

  // 2. Apply video quality profile
  const videoTrack = localStream?.getVideoTracks()[0] ?? null;
  const videoSender = senders.find((s) => s.track?.kind === "video");

  const isAudioOnly = profile.level === "critical";

  if (videoTrack) {
    videoTrack.enabled = !userCameraOff && !isAudioOnly;
    if (!isAudioOnly && !userCameraOff) {
      try {
        await videoTrack.applyConstraints({
          width: { ideal: profile.width, max: profile.width },
          height: { ideal: profile.height, max: profile.height },
          frameRate: { ideal: profile.fps, max: profile.fps },
        });
      } catch {
        // Ignore constraint errors if camera rejects exact values
      }
    }
  }

  if (videoSender && typeof videoSender.getParameters === "function") {
    try {
      const params = videoSender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }

      const encoding = params.encodings[0] as RTCRtpEncodingParameters & {
        priority?: string;
        networkPriority?: string;
      };

      if (isAudioOnly) {
        encoding.active = false;
        encoding.maxBitrate = 0;
      } else {
        encoding.active = !userCameraOff;
        encoding.maxBitrate = profile.maxBitrateBps;
        encoding.maxFramerate = profile.fps;
        encoding.priority = "low";
        encoding.networkPriority = "low";

        const trackWidth = videoTrack?.getSettings?.().width;
        if (trackWidth && trackWidth > profile.width && profile.width > 0) {
          encoding.scaleResolutionDownBy = Math.max(1, trackWidth / profile.width);
        } else {
          encoding.scaleResolutionDownBy = 1;
        }
      }

      await videoSender.setParameters(params);
    } catch {
      // Ignore setParameters failures on unsupported browsers
    }
  }
}
