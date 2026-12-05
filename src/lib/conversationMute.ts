import type { CallUiState, GroupCallUiState } from "../types/chat";

export function shouldPlayIncomingMessageSound(input: {
  isFromOther: boolean;
  deletedAt: string | null;
  muted: boolean;
}): boolean {
  return input.isFromOther && !input.deletedAt && !input.muted;
}

export function resolveDirectRingtoneMode(input: {
  callState: CallUiState;
  hasLocalStreamOrCall: boolean;
  conversationId: string | null | undefined;
  mutedConversationIds?: ReadonlySet<string>;
}): "outgoing" | "incoming" | "none" {
  if (input.callState === "calling" && input.hasLocalStreamOrCall) {
    return "outgoing";
  }
  if (input.callState === "ringing") {
    const isMuted = Boolean(
      input.conversationId &&
        input.mutedConversationIds?.has(input.conversationId)
    );
    return isMuted ? "none" : "incoming";
  }
  return "none";
}

export function resolveGroupRingtoneMode(input: {
  groupCallState: GroupCallUiState;
  conversationId: string | null | undefined;
  mutedConversationIds?: ReadonlySet<string>;
}): "incoming" | "none" {
  if (input.groupCallState !== "ringing") {
    return "none";
  }
  const isMuted = Boolean(
    input.conversationId &&
      input.mutedConversationIds?.has(input.conversationId)
  );
  return isMuted ? "none" : "incoming";
}
