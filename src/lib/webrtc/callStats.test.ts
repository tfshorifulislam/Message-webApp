import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseRtcStatsReports } from "./callStats";

function makeStatsReport(entries: Record<string, unknown>[]): RTCStatsReport {
  const map = new Map<string, unknown>();
  entries.forEach((e, idx) => {
    const id = typeof e.id === "string" ? e.id : `stat-${idx}`;
    map.set(id, { ...e, id });
  });
  return map as unknown as RTCStatsReport;
}

describe("WebRTC callStats parser", () => {
  it("extracts actual 1080p video resolution, FPS, bitrate, Opus codec, jitter, and RTT", () => {
    const report1 = makeStatsReport([
      { id: "codec-v", type: "codec", mimeType: "video/VP8" },
      { id: "codec-a", type: "codec", mimeType: "audio/opus" },
      {
        id: "in-v",
        type: "inbound-rtp",
        kind: "video",
        codecId: "codec-v",
        frameWidth: 1920,
        frameHeight: 1080,
        framesPerSecond: 30,
        bytesReceived: 1_000_000,
        packetsReceived: 1000,
        packetsLost: 2,
        jitter: 0.008,
      },
      {
        id: "out-v",
        type: "outbound-rtp",
        kind: "video",
        codecId: "codec-v",
        frameWidth: 1920,
        frameHeight: 1080,
        framesPerSecond: 30,
        bytesSent: 1_200_000,
        qualityLimitationReason: "none",
      },
      {
        id: "in-a",
        type: "inbound-rtp",
        kind: "audio",
        codecId: "codec-a",
        bytesReceived: 40_000,
        packetsReceived: 500,
        packetsLost: 0,
        jitter: 0.004,
      },
      {
        id: "pair-1",
        type: "candidate-pair",
        nominated: true,
        currentRoundTripTime: 0.032,
      },
    ]);

    const s1 = parseRtcStatsReports([report1], null, 1000);

    const report2 = makeStatsReport([
      { id: "codec-v", type: "codec", mimeType: "video/VP8" },
      { id: "codec-a", type: "codec", mimeType: "audio/opus" },
      {
        id: "in-v",
        type: "inbound-rtp",
        kind: "video",
        codecId: "codec-v",
        frameWidth: 1920,
        frameHeight: 1080,
        framesPerSecond: 30,
        bytesReceived: 1_650_000, // +650 KB in 2s = 2600 kbps
        packetsReceived: 1500,
        packetsLost: 3,
        jitter: 0.008,
      },
      {
        id: "out-v",
        type: "outbound-rtp",
        kind: "video",
        codecId: "codec-v",
        frameWidth: 1920,
        frameHeight: 1080,
        framesPerSecond: 30,
        bytesSent: 1_900_000, // +700 KB in 2s = 2800 kbps
        qualityLimitationReason: "none",
      },
      {
        id: "in-a",
        type: "inbound-rtp",
        kind: "audio",
        codecId: "codec-a",
        bytesReceived: 56_000, // +16 KB in 2s = 64 kbps
        packetsReceived: 600,
        packetsLost: 0,
        jitter: 0.004,
      },
      {
        id: "pair-1",
        type: "candidate-pair",
        nominated: true,
        currentRoundTripTime: 0.032,
      },
    ]);

    const s2 = parseRtcStatsReports([report2], s1, 3000);

    assert.equal(s2.inboundVideo.width, 1920);
    assert.equal(s2.inboundVideo.height, 1080);
    assert.equal(s2.inboundVideo.fps, 30);
    assert.equal(s2.inboundVideo.bitrateKbps, 2600);
    assert.equal(s2.inboundVideo.codec, "VP8");
    assert.equal(s2.outboundVideo.bitrateKbps, 2800);
    assert.equal(s2.audio.codec, "OPUS");
    assert.equal(s2.audio.inboundBitrateKbps, 64);
    assert.equal(s2.rttMs, 32);
    assert.equal(s2.inboundVideo.jitterMs, 8);
  });
});
