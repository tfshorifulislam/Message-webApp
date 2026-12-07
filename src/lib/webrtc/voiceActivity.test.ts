import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getVoiceRingStyle,
  haveAudioLevelsChanged,
  normalizeAudioLevel,
} from "./voiceActivity";

describe("voiceActivity helpers", () => {
  it("returns 0 when muted or silent and scales monotonically with voice volume", () => {
    assert.equal(normalizeAudioLevel(0.6, true, true), 0);
    assert.equal(normalizeAudioLevel(0.01, false, false), 0);

    const quiet = normalizeAudioLevel(0.08, true, false);
    const loud = normalizeAudioLevel(0.75, true, false);
    assert.ok(quiet > 0 && quiet < loud);
    assert.ok(loud <= 1);
  });

  it("omits ring style when silent and scales spread/opacity when active", () => {
    assert.equal(getVoiceRingStyle(0), undefined);
    const lowStyle = getVoiceRingStyle(0.2);
    const highStyle = getVoiceRingStyle(0.9);
    assert.ok(lowStyle?.boxShadow);
    assert.ok(highStyle?.boxShadow);
    assert.notEqual(lowStyle?.boxShadow, highStyle?.boxShadow);
  });

  it("detects meaningful audio level transitions without noisy churn", () => {
    assert.equal(haveAudioLevelsChanged({ a: 0 }, { a: 0 }), false);
    assert.equal(haveAudioLevelsChanged({ a: 0.4 }, { a: 0.41 }), false);
    assert.equal(haveAudioLevelsChanged({ a: 0.4 }, { a: 0 }), true);
    assert.equal(haveAudioLevelsChanged({ a: 0.2 }, { a: 0.5 }), true);
  });
});
