import { io, type Socket } from "socket.io-client";
import type {
  Chat,
  ConversationParticipant,
  ConversationRole,
  Message,
  MessageContentType,
  MessageStatus,
} from "@/types/chat";

const RAW_SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:8000";

export const SOCKET_URL = RAW_SOCKET_URL.replace(/\/+$/, "");

export const SOCKET_EVENTS = {
  CONVERSATION_JOIN: "conversation:join",
  CONVERSATION_LEAVE: "conversation:leave",
  CONVERSATION_READ: "conversation:read",
  GROUP_JOIN: "group:join",
  GROUP_LEAVE: "group:leave",
  GROUP_UPDATED: "group:updated",
  GROUP_MEMBER_ADDED: "group:member_added",
  GROUP_MEMBER_REMOVED: "group:member_removed",
  GROUP_MEMBER_ROLE_UPDATED: "group:member_role_updated",
  MESSAGE_SEND: "message:send",
  MESSAGE_NEW: "message:new",
  MESSAGE_UPDATED: "message:updated",
  MESSAGE_DELETED: "message:deleted",
  MESSAGE_READ: "message:read",
  MESSAGE_STATUS: "message:status",
  TYPING_START: "typing:start",
  TYPING_STOP: "typing:stop",
  USER_ONLINE: "user:online",
  USER_OFFLINE: "user:offline",
} as const;

export type SocketAck<T = unknown> = {
  ok: boolean;
  data?: T;
  error?: string;
};

export type MessageDeletedPayload = {
  id: string;
  conversationId: string;
  deletedAt: string | null;
};

export type MessageStatusPayload = {
  messageId: string;
  conversationId: string;
  userId: string;
  status: MessageStatus;
};

export type ConversationReadPayload = {
  conversationId: string;
  userId: string;
  messageIds: string[];
  status: MessageStatus;
};

export type TypingPayload = {
  conversationId: string;
  userId: string;
  userName?: string;
};

export type GroupUpdatedPayload = {
  conversationId: string;
  conversation: Chat;
};

export type GroupMemberAddedPayload = {
  conversationId: string;
  addedUserIds: string[];
  participants: ConversationParticipant[];
};

export type GroupMemberRemovedPayload = {
  conversationId: string;
  userId: string;
  groupDeleted?: boolean;
};

export type GroupMemberRoleUpdatedPayload = {
  conversationId: string;
  userId: string;
  role: ConversationRole;
};

export type UserOnlinePayload = {
  userId: string;
};

export type UserOfflinePayload = {
  userId: string;
  lastSeen: string;
};

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(SOCKET_URL, {
      withCredentials: true,
      autoConnect: false,
      transports: ["websocket", "polling"],
    });
  }
  return socketInstance;
}

export function connectSocket(): Socket {
  const socket = getSocket();
  if (!socket.connected) {
    socket.connect();
  }
  return socket;
}

export function disconnectSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}

export function joinConversationRoom(conversationId: string): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.CONVERSATION_JOIN, { conversationId });
  }
}

export function joinGroupRoom(conversationId: string): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.GROUP_JOIN, { conversationId });
  }
}

export function leaveGroupRoom(conversationId: string): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.GROUP_LEAVE, { conversationId });
  }
}

export function emitMessageSend(
  payload: {
    conversationId: string;
    content: string;
    messageType?: MessageContentType;
    replyToId?: string;
  },
  ack?: (response: SocketAck<Message>) => void
): void {
  const socket = getSocket();
  socket.emit(SOCKET_EVENTS.MESSAGE_SEND, payload, ack);
}

export function emitMessageRead(messageId: string): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.MESSAGE_READ, { messageId });
  }
}

export function emitConversationRead(conversationId: string): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.CONVERSATION_READ, { conversationId });
  }
}

export function emitTypingStart(conversationId: string): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.TYPING_START, { conversationId });
  }
}

export function emitTypingStop(conversationId: string): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.TYPING_STOP, { conversationId });
  }
}
