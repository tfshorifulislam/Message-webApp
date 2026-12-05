import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildFallbackWaveform,
  downsampleWaveform,
  formatVoiceDuration,
  pickSupportedVoiceMimeType,
} from "./voiceMessage";

describe("voiceMessage helpers", () => {
  it("formats voice durations cleanly across seconds and minutes", () => {
    assert.equal(formatVoiceDuration(0), "0:00");
    assert.equal(formatVoiceDuration(4900), "0:04");
    assert.equal(formatVoiceDuration(65_000), "1:05");
    assert.equal(formatVoiceDuration(-100), "0:00");
    assert.equal(formatVoiceDuration(Number.NaN), "0:00");
  });

  it("picks best supported MIME type for desktop and mobile Safari browsers", () => {
    assert.equal(
      pickSupportedVoiceMimeType((mime) => mime === "audio/webm;codecs=opus"),
      "audio/webm;codecs=opus"
    );
    assert.equal(
      pickSupportedVoiceMimeType((mime) => mime === "audio/mp4;codecs=mp4a.40.2" || mime === "audio/mp4"),
      "audio/mp4;codecs=mp4a.40.2"
    );
    assert.equal(pickSupportedVoiceMimeType(() => false), null);
  });

  it("downsamples and normalizes waveform bars cleanly", () => {
    const downsampled = downsampleWaveform([0.01, 0.5, 0.9, 1.5, 0.2, 0.4], 12);
    assert.equal(downsampled.length, 12);
    assert.ok(downsampled.every((v) => v >= 0.1 && v <= 1));

    const fallback = buildFallbackWaveform("msg-123", 28);
    assert.equal(fallback.length, 28);
    assert.deepEqual(fallback, buildFallbackWaveform("msg-123", 28));
  });
});
