import type { Chat } from "../types/chat";

export const MESSAGE_REQUEST_MAX_MESSAGES = 3;
export const MESSAGE_REQUEST_MAX_CHARS = 50;

export function countMessageChars(value: string): number {
  return [...value].length;
}

export function isIncomingMessageRequest(
  chat: Chat,
  currentUserId: string
): boolean {
  const status = chat.relationshipStatus ?? chat.requestStatus;
  return (
    chat.type === "private" &&
    status === "pending" &&
    Boolean(chat.requestInitiatorId) &&
    chat.requestInitiatorId !== currentUserId
  );
}

export function isOutgoingMessageRequest(
  chat: Chat,
  currentUserId: string
): boolean {
  const status = chat.relationshipStatus ?? chat.requestStatus;
  return (
    chat.type === "private" &&
    status === "pending" &&
    chat.requestInitiatorId === currentUserId
  );
}

export function getOutgoingRequestQuota(chat: Chat): {
  messagesUsed: number;
  messagesRemaining: number;
  charsUsed: number;
  charsRemaining: number;
  limitReached: boolean;
} {
  const messagesUsed = Math.max(0, chat.requestMessageCount ?? 0);
  const charsUsed = Math.max(0, chat.requestCharCount ?? 0);
  const messagesRemaining = Math.max(
    0,
    MESSAGE_REQUEST_MAX_MESSAGES - messagesUsed
  );
  const charsRemaining = Math.max(0, MESSAGE_REQUEST_MAX_CHARS - charsUsed);

  return {
    messagesUsed,
    messagesRemaining,
    charsUsed,
    charsRemaining,
    limitReached: messagesRemaining === 0 || charsRemaining === 0,
  };
}
