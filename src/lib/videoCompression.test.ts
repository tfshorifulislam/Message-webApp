import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeMinAcceptableVideoKbps,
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
});
