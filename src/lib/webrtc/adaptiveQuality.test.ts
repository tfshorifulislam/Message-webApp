import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AdaptiveQualityController,
  applyAdaptiveProfileToPeerConnection,
  detectCameraCapabilities,
  evaluateTargetQualityLevel,
  extractNetworkMetricsFromStats,
  getMaxSupportedProfileLevel,
  getProfileByLevel,
  VIDEO_QUALITY_PROFILES,
} from "./adaptiveQuality";

describe("Adaptive WebRTC Video Quality System", () => {
  it("defines all 6 required quality profiles up to 1080p", () => {
    const levels = VIDEO_QUALITY_PROFILES.map((p) => p.level);
    assert.deepEqual(levels, [
      "excellent",
      "very_good",
      "good",
      "medium",
      "weak",
      "critical",
    ]);

    const excellent = getProfileByLevel("excellent");
    assert.equal(excellent.width, 1920);
    assert.equal(excellent.height, 1080);
    assert.equal(excellent.fps, 30);

    const critical = getProfileByLevel("critical");
    assert.equal(critical.width, 0);
    assert.equal(critical.height, 0);
    assert.equal(critical.fps, 0);
  });

  it("caps maximum quality based on camera hardware capabilities", () => {
    const hd1080Track = {
      getCapabilities: () => ({
        width: { max: 1920 },
        height: { max: 1080 },
        frameRate: { max: 30 },
      }),
    } as unknown as MediaStreamTrack;
    assert.equal(
      getMaxSupportedProfileLevel(detectCameraCapabilities(hd1080Track)),
      "excellent"
    );

    const hd720Track = {
      getCapabilities: () => ({
        width: { max: 1280 },
        height: { max: 720 },
        frameRate: { max: 30 },
      }),
    } as unknown as MediaStreamTrack;
    assert.equal(
      getMaxSupportedProfileLevel(detectCameraCapabilities(hd720Track)),
      "very_good"
    );

    // Even with excellent network stats, 720p camera must never be promised 1080p
    const target = evaluateTargetQualityLevel(
      {
        packetLossRate: 0,
        rttMs: 20,
        jitterMs: 3,
        availableOutgoingBitrateBps: 5_000_000,
      },
      "very_good"
    );
    assert.equal(target, "very_good");
  });

  it("evaluates all 6 quality levels from simulated network conditions", () => {
    assert.equal(
      evaluateTargetQualityLevel(
        {
          packetLossRate: 0.001,
          rttMs: 30,
          jitterMs: 5,
          availableOutgoingBitrateBps: 3_000_000,
        },
        "excellent"
      ),
      "excellent"
    );

    assert.equal(
      evaluateTargetQualityLevel(
        {
          packetLossRate: 0.006,
          rttMs: 110,
          jitterMs: 16,
          availableOutgoingBitrateBps: 1_500_000,
        },
        "excellent"
      ),
      "very_good"
    );

    assert.equal(
      evaluateTargetQualityLevel(
        {
          packetLossRate: 0.02,
          rttMs: 180,
          jitterMs: 28,
          availableOutgoingBitrateBps: 700_000,
        },
        "excellent"
      ),
      "good"
    );

    assert.equal(
      evaluateTargetQualityLevel(
        {
          packetLossRate: 0.04,
          rttMs: 280,
          jitterMs: 40,
          availableOutgoingBitrateBps: 350_000,
        },
        "excellent"
      ),
      "medium"
    );

    assert.equal(
      evaluateTargetQualityLevel(
        {
          packetLossRate: 0.07,
          rttMs: 420,
          jitterMs: 55,
          availableOutgoingBitrateBps: 180_000,
        },
        "excellent"
      ),
      "weak"
    );

    assert.equal(
      evaluateTargetQualityLevel(
        {
          packetLossRate: 0.15,
          rttMs: 650,
          jitterMs: 90,
          availableOutgoingBitrateBps: 60_000,
        },
        "excellent"
      ),
      "critical"
    );
  });

  it("applies hysteresis to prevent flapping and upgrades/downgrades smoothly", () => {
    const controller = new AdaptiveQualityController("very_good", "excellent");
    const goodMetrics = {
      packetLossRate: 0,
      rttMs: 25,
      jitterMs: 4,
      availableOutgoingBitrateBps: 3_500_000,
    };

    // Upgrade to 1080p requires 3 consecutive clean samples
    let t = 20_000;
    for (let i = 0; i < 2; i++) {
      const res = controller.update(goodMetrics, (t += 2000));
      assert.equal(res.changed, false);
      assert.equal(res.profile.level, "very_good");
    }
    const upgraded = controller.update(goodMetrics, (t += 2000));
    assert.equal(upgraded.changed, true);
    assert.equal(upgraded.profile.level, "excellent");

    // Single transient spike should NOT trigger downgrade (hysteresis = 2)
    const mediumMetrics = {
      packetLossRate: 0.04,
      rttMs: 280,
      jitterMs: 38,
      availableOutgoingBitrateBps: 350_000,
    };
    const spike1 = controller.update(mediumMetrics, (t += 2000));
    assert.equal(spike1.changed, false);
    assert.equal(spike1.profile.level, "excellent");

    // Sustained bad sample triggers step down
    const spike2 = controller.update(mediumMetrics, (t += 2000));
    assert.equal(spike2.changed, true);
    assert.equal(spike2.profile.level, "very_good");

    // Severe packet loss drops immediately to critical (audio-only)
    const criticalRes = controller.update(
      {
        packetLossRate: 0.18,
        rttMs: 700,
        jitterMs: 100,
        availableOutgoingBitrateBps: 50_000,
      },
      (t += 2000)
    );
    assert.equal(criticalRes.changed, true);
    assert.equal(criticalRes.profile.level, "critical");

    // Cooldown prevents immediate upgrade right after downgrade
    const duringCooldown = controller.update(goodMetrics, t + 4000);
    assert.equal(duringCooldown.changed, false);
    assert.equal(duringCooldown.profile.level, "critical");

    // After cooldown + 3 clean samples, recovers one step to weak
    t += 12_000;
    for (let i = 0; i < 2; i++) {
      assert.equal(controller.update(goodMetrics, (t += 2000)).changed, false);
    }
    const recovered = controller.update(goodMetrics, (t += 2000));
    assert.equal(recovered.changed, true);
    assert.equal(recovered.profile.level, "weak");
  });

  it("extracts RTT, jitter, packet loss, and bitrate from RTCStatsReport", () => {
    const fakeReport = new Map<string, Record<string, unknown>>([
      [
        "cp1",
        {
          type: "candidate-pair",
          nominated: true,
          state: "succeeded",
          currentRoundTripTime: 0.12,
          availableOutgoingBitrate: 1_400_000,
        },
      ],
      [
        "rir1",
        {
          type: "remote-inbound-rtp",
          kind: "video",
          jitter: 0.02,
          packetsLost: 5,
          packetsReceived: 95,
        },
      ],
    ]) as unknown as RTCStatsReport;

    const { metrics } = extractNetworkMetricsFromStats(fakeReport, null);
    assert.equal(metrics.rttMs, 120);
    assert.equal(metrics.jitterMs, 20);
    assert.equal(metrics.availableOutgoingBitrateBps, 1_400_000);
    assert.equal(metrics.packetLossRate, 0.05);
  });

  it("preserves audio high priority while adjusting video sender parameters", async () => {
    let audioSetParams: Record<string, unknown> | null = null;
    let videoSetParams: Record<string, unknown> | null = null;
    let constrainedValues: Record<string, unknown> | null = null;

    const fakeAudioSender = {
      track: { kind: "audio" },
      getParameters: () => ({ encodings: [{}] }),
      setParameters: async (p: Record<string, unknown>) => {
        audioSetParams = p;
      },
    };
    const fakeVideoTrack = {
      kind: "video",
      enabled: true,
      getSettings: () => ({ width: 1920, height: 1080 }),
      applyConstraints: async (c: Record<string, unknown>) => {
        constrainedValues = c;
      },
    };
    const fakeVideoSender = {
      track: fakeVideoTrack,
      getParameters: () => ({ encodings: [{}] }),
      setParameters: async (p: Record<string, unknown>) => {
        videoSetParams = p;
      },
    };

    const fakePc = {
      getSenders: () => [fakeAudioSender, fakeVideoSender],
    } as unknown as RTCPeerConnection;

    const fakeStream = {
      getVideoTracks: () => [fakeVideoTrack],
    } as unknown as MediaStream;

    // Apply medium (360p 24fps)
    await applyAdaptiveProfileToPeerConnection(
      fakePc,
      fakeStream,
      getProfileByLevel("medium"),
      false
    );

    assert.equal(
      (audioSetParams as unknown as { encodings: Array<{ priority: string }> })
        .encodings[0].priority,
      "high"
    );
    assert.equal(
      (
        videoSetParams as unknown as {
          encodings: Array<{ maxBitrate: number; maxFramerate: number }>;
        }
      ).encodings[0].maxBitrate,
      getProfileByLevel("medium").maxBitrateBps
    );
    assert.equal(
      (
        videoSetParams as unknown as {
          encodings: Array<{ maxFramerate: number }>;
        }
      ).encodings[0].maxFramerate,
      24
    );
    assert.equal(
      (
        videoSetParams as unknown as {
          degradationPreference?: string;
        }
      ).degradationPreference,
      "maintain-resolution"
    );
    assert.equal(constrainedValues, null);
    assert.equal(fakeVideoTrack.enabled, true);

    // Apply critical (audio-only fallback)
    await applyAdaptiveProfileToPeerConnection(
      fakePc,
      fakeStream,
      getProfileByLevel("critical"),
      false
    );
    assert.equal(fakeVideoTrack.enabled, false);
    assert.equal(
      (
        videoSetParams as unknown as {
          encodings: Array<{ active: boolean; maxBitrate: number }>;
        }
      ).encodings[0].active,
      false
    );
  });
});
