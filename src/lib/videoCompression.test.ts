import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeMinAcceptableVideoKbps,
  MAX_MESSAGE_VIDEO_BYTES,
  MAX_OPTIMIZED_VIDEO_BYTES,
  planAdaptiveVideoBitrate,
} from "./videoCompression";

describe("videoCompression adaptive bitrate planner", () => {
  it("computes high enough bitrate within 50 MB for 30s 1080p video", () => {
    const plan = planAdaptiveVideoBitrate({
      durationSeconds: 30,
      width: 1080,
      height: 1920,
    });
    assert.ok(plan.videoKbps >= plan.minAcceptableKbps);
    const estimatedBytes =
      ((plan.videoKbps + plan.audioKbps) * 1000 * 30) / 8;
    assert.ok(estimatedBytes <= MAX_OPTIMIZED_VIDEO_BYTES);
  });

  it("rejects 4K 60s video if budget falls below minimum acceptable quality floor", () => {
    const min4k = computeMinAcceptableVideoKbps(3840, 2160);
    assert.equal(min4k, 1800);

    // Force an artificially tight budget (5 MB for 60s 4K) to verify quality floor rejection
    assert.throws(
      () =>
        planAdaptiveVideoBitrate({
          durationSeconds: 60,
          width: 3840,
          height: 2160,
          maxOutputBytes: 5 * 1024 * 1024,
        }),
      /unacceptable quality loss/i
    );
  });

  it("plans message videos within the 10 MB direct-upload cap", () => {
    // Client target stays below the server's 10,000,000-byte raw cap.
    assert.ok(MAX_MESSAGE_VIDEO_BYTES < 10_000_000);

    const plan = planAdaptiveVideoBitrate({
      durationSeconds: 30,
      width: 1280,
      height: 720,
      maxOutputBytes: MAX_MESSAGE_VIDEO_BYTES,
    });
    assert.ok(plan.videoKbps >= plan.minAcceptableKbps);
    const estimatedBytes =
      ((plan.videoKbps + plan.audioKbps) * 1000 * 30) / 8;
    assert.ok(estimatedBytes <= MAX_MESSAGE_VIDEO_BYTES);

    // A long 1080p clip cannot stay intelligible under the message cap.
    assert.throws(
      () =>
        planAdaptiveVideoBitrate({
          durationSeconds: 180,
          width: 1080,
          height: 1920,
          maxOutputBytes: MAX_MESSAGE_VIDEO_BYTES,
        }),
      /unacceptable quality loss/i
    );
  });
});
