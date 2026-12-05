import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  resolveDirectRingtoneMode,
  resolveGroupRingtoneMode,
  shouldPlayIncomingMessageSound,
} from "./conversationMute";

describe("per-conversation mute sound & ringtone helpers", () => {
  it("disables incoming message sounds only for muted conversations", () => {
    assert.equal(
      shouldPlayIncomingMessageSound({
        isFromOther: true,
        deletedAt: null,
        muted: true,
      }),
      false
    );
    assert.equal(
      shouldPlayIncomingMessageSound({
        isFromOther: true,
        deletedAt: null,
        muted: false,
      }),
      true
    );
    assert.equal(
      shouldPlayIncomingMessageSound({
        isFromOther: false,
        deletedAt: null,
        muted: false,
      }),
      false
    );
  });

  it("disables incoming 1:1 call ringtone for muted conversations without affecting others or outgoing ringback", () => {
    const mutedSet = new Set(["conv-muted"]);

    assert.equal(
      resolveDirectRingtoneMode({
        callState: "ringing",
        hasLocalStreamOrCall: false,
        conversationId: "conv-muted",
        mutedConversationIds: mutedSet,
      }),
      "none"
    );
    assert.equal(
      resolveDirectRingtoneMode({
        callState: "ringing",
        hasLocalStreamOrCall: false,
        conversationId: "conv-unmuted",
        mutedConversationIds: mutedSet,
      }),
      "incoming"
    );
    assert.equal(
      resolveDirectRingtoneMode({
        callState: "calling",
        hasLocalStreamOrCall: true,
        conversationId: "conv-muted",
        mutedConversationIds: mutedSet,
      }),
      "outgoing"
    );
  });

  it("disables incoming group call ringtone only when that group is muted", () => {
    const mutedSet = new Set(["group-muted"]);

    assert.equal(
      resolveGroupRingtoneMode({
        groupCallState: "ringing",
        conversationId: "group-muted",
        mutedConversationIds: mutedSet,
      }),
      "none"
    );
    assert.equal(
      resolveGroupRingtoneMode({
        groupCallState: "ringing",
        conversationId: "group-active",
        mutedConversationIds: mutedSet,
      }),
      "incoming"
    );
    assert.equal(
      resolveGroupRingtoneMode({
        groupCallState: "connected",
        conversationId: "group-active",
        mutedConversationIds: mutedSet,
      }),
      "none"
    );
  });
});
