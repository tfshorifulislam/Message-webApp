import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Chat } from "../types/chat";
import {
  countMessageChars,
  getCallDisabledReasonForChat,
  getOutgoingRequestQuota,
  isIncomingMessageRequest,
  isOutgoingMessageRequest,
  isPrivateChatBlocked,
  isPrivateChatPendingRequest,
} from "./messageRequest";

function makePrivateChat(overrides: Partial<Chat> = {}): Chat {
  return {
    id: "conv-1",
    type: "private",
    name: "Alex",
    username: "alex",
    avatar: null,
    description: "",
    createdBy: null,
    memberCount: 2,
    currentUserRole: "member",
    requestStatus: "pending",
    requestInitiatorId: "user-a",
    requestMessageCount: 0,
    requestCharCount: 0,
    lastMessage: "",
    lastMessageAt: null,
    unreadCount: 0,
    online: false,
    pinned: false,
    participant: null,
    createdAt: "2026-12-05T00:00:00.000Z",
    updatedAt: "2026-12-05T00:00:00.000Z",
    ...overrides,
  };
}

describe("messageRequest helpers", () => {
  it("identifies incoming vs outgoing pending requests accurately", () => {
    const pending = makePrivateChat();
    assert.equal(isOutgoingMessageRequest(pending, "user-a"), true);
    assert.equal(isIncomingMessageRequest(pending, "user-a"), false);
    assert.equal(isIncomingMessageRequest(pending, "user-b"), true);
    assert.equal(isOutgoingMessageRequest(pending, "user-b"), false);

    const accepted = makePrivateChat({ requestStatus: "accepted" });
    assert.equal(isOutgoingMessageRequest(accepted, "user-a"), false);
    assert.equal(isIncomingMessageRequest(accepted, "user-b"), false);
  });

  it("computes remaining message and combined character quotas", () => {
    assert.deepEqual(
      getOutgoingRequestQuota(
        makePrivateChat({ requestMessageCount: 2, requestCharCount: 38 })
      ),
      {
        messagesUsed: 2,
        messagesRemaining: 1,
        charsUsed: 38,
        charsRemaining: 12,
        limitReached: false,
      }
    );

    assert.equal(
      getOutgoingRequestQuota(
        makePrivateChat({ requestMessageCount: 3, requestCharCount: 15 })
      ).limitReached,
      true
    );

    assert.equal(
      getOutgoingRequestQuota(
        makePrivateChat({ requestMessageCount: 1, requestCharCount: 50 })
      ).limitReached,
      true
    );
  });

  it("counts Unicode characters accurately", () => {
    assert.equal(countMessageChars("Hello 👋"), 7);
  });

  it("disables calling during pending or blocked 1:1 chats and allows after acceptance", () => {
    const pendingSenderView = makePrivateChat({
      relationshipStatus: "pending",
      requestStatus: "pending",
      requestInitiatorId: "user-a",
    });
    const pendingReceiverView = makePrivateChat({
      relationshipStatus: "pending",
      requestStatus: "pending",
      requestInitiatorId: "user-b",
    });
    assert.equal(isPrivateChatPendingRequest(pendingSenderView), true);
    assert.equal(isPrivateChatPendingRequest(pendingReceiverView), true);
    assert.equal(
      getCallDisabledReasonForChat(pendingSenderView),
      "Accept the message request before starting a call."
    );
    assert.equal(
      getCallDisabledReasonForChat(pendingReceiverView),
      "Accept the message request before starting a call."
    );

    const accepted = makePrivateChat({
      relationshipStatus: "accepted",
      requestStatus: "accepted",
    });
    assert.equal(isPrivateChatPendingRequest(accepted), false);
    assert.equal(isPrivateChatBlocked(accepted), false);
    assert.equal(getCallDisabledReasonForChat(accepted), null);

    const blocked = makePrivateChat({
      relationshipStatus: "blocked",
      requestStatus: "rejected",
    });
    assert.equal(isPrivateChatBlocked(blocked), true);
    assert.equal(isPrivateChatPendingRequest(blocked), false);
    assert.equal(
      getCallDisabledReasonForChat(blocked),
      "Calls are disabled because this conversation is blocked."
    );

    const groupChat = makePrivateChat({
      type: "group",
      relationshipStatus: "pending",
      requestStatus: "pending",
    });
    assert.equal(getCallDisabledReasonForChat(groupChat), null);
  });
});
