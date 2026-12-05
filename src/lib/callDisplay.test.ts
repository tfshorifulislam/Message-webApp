import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CallRecord } from "../types/chat";
import {
  formatCallDuration,
  getTimelineCallPresentation,
  isFinalizedCall,
} from "./callDisplay";

function makeCall(overrides: Partial<CallRecord> = {}): CallRecord {
  return {
    id: "call-1",
    conversationId: "conv-1",
    callerId: "user-a",
    receiverId: "user-b",
    callType: "audio",
    status: "completed",
    startedAt: "2026-12-05T06:00:00.000Z",
    endedAt: "2026-12-05T06:02:15.000Z",
    durationSeconds: 135,
    createdAt: "2026-12-05T05:59:55.000Z",
    ...overrides,
  };
}

describe("callDisplay", () => {
  it("formats durations cleanly across seconds, minutes, and hours", () => {
    assert.equal(formatCallDuration(0), "");
    assert.equal(formatCallDuration(42), "42s");
    assert.equal(formatCallDuration(135), "2m 15s");
    assert.equal(formatCallDuration(3660), "1h 1m");
  });

  it("filters out in-progress call statuses from timeline", () => {
    assert.equal(isFinalizedCall(makeCall({ status: "ringing" })), false);
    assert.equal(isFinalizedCall(makeCall({ status: "accepted" })), false);
    assert.equal(isFinalizedCall(makeCall({ status: "completed" })), true);
    assert.equal(isFinalizedCall(makeCall({ status: "missed" })), true);
    assert.equal(isFinalizedCall(makeCall({ status: "cancelled" })), true);
    assert.equal(isFinalizedCall(makeCall({ status: "rejected" })), true);
  });

  it("formats answered audio and video calls for both caller and receiver", () => {
    const audioCall = makeCall({ callType: "audio", durationSeconds: 75 });
    const callerView = getTimelineCallPresentation(audioCall, "user-a");
    const receiverView = getTimelineCallPresentation(audioCall, "user-b");

    assert.equal(callerView.title, "Audio Call");
    assert.equal(callerView.subtitle, "1m 15s");
    assert.equal(callerView.variant, "outgoing");

    assert.equal(receiverView.title, "Audio Call");
    assert.equal(receiverView.subtitle, "1m 15s");
    assert.equal(receiverView.variant, "incoming");

    const videoCall = makeCall({ callType: "video", durationSeconds: 18 });
    assert.equal(getTimelineCallPresentation(videoCall, "user-a").title, "Video Call");
    assert.equal(getTimelineCallPresentation(videoCall, "user-b").title, "Video Call");
  });

  it("shows Missed Call to receiver and reason to caller when unanswered", () => {
    const missedVideo = makeCall({
      callType: "video",
      status: "missed",
      startedAt: null,
      durationSeconds: 0,
    });
    const receiverMissed = getTimelineCallPresentation(missedVideo, "user-b");
    const callerUnanswered = getTimelineCallPresentation(missedVideo, "user-a");

    assert.equal(receiverMissed.title, "Missed Call");
    assert.equal(receiverMissed.variant, "missed");
    assert.equal(receiverMissed.subtitle, "Video");

    assert.equal(callerUnanswered.title, "Video Call");
    assert.equal(callerUnanswered.variant, "outgoing");
    assert.equal(callerUnanswered.subtitle, "No answer");

    const cancelledAudio = makeCall({
      callType: "audio",
      status: "cancelled",
      startedAt: null,
      durationSeconds: 0,
    });
    assert.equal(
      getTimelineCallPresentation(cancelledAudio, "user-b").title,
      "Missed Call"
    );
    assert.equal(
      getTimelineCallPresentation(cancelledAudio, "user-a").subtitle,
      "Cancelled"
    );
  });
});
