import { io, type Socket } from "socket.io-client";
import type {
  ActiveGroupCallSummary,
  CallParticipantProfile,
  CallRecord,
  CallType,
  Chat,
  ConversationParticipant,
  ConversationRole,
  GroupCallConnectionStatus,
  GroupCallParticipant,
  Message,
  MessageContentType,
  MessageRequestStatus,
  MessageStatus,
  RelationshipStatus,
} from "@/types/chat";

const RAW_SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:8000";

export const SOCKET_URL = RAW_SOCKET_URL.replace(/\/+$/, "");

export const SOCKET_EVENTS = {
  CONVERSATION_JOIN: "conversation:join",
  CONVERSATION_LEAVE: "conversation:leave",
  CONVERSATION_READ: "conversation:read",
  CONVERSATION_DELETED: "conversation:deleted",
  CONVERSATION_REQUEST_UPDATED: "conversation:request_updated",
  CONVERSATION_MUTE_UPDATED: "conversation:mute_updated",
  CONVERSATION_ARCHIVE_UPDATED: "conversation:archive_updated",
  CONVERSATION_DISAPPEARING_UPDATED: "conversation:disappearing_updated",
  RELATIONSHIP_UPDATED: "relationship:updated",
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
  MESSAGE_REACTION_UPDATED: "message:reaction:updated",
  MESSAGE_PIN_UPDATED: "message:pin:updated",
  STATUS_REACTION_UPDATED: "status:reaction:updated",
  TYPING_START: "typing:start",
  TYPING_STOP: "typing:stop",
  USER_ONLINE: "user:online",
  USER_OFFLINE: "user:offline",
  CALL_INITIATE: "call:initiate",
  CALL_INCOMING: "call:incoming",
  CALL_OUTGOING: "call:outgoing",
  CALL_RINGING: "call:ringing",
  CALL_ACCEPT: "call:accept",
  CALL_ACCEPTED: "call:accepted",
  CALL_REJECT: "call:reject",
  CALL_REJECTED: "call:rejected",
  CALL_CANCEL: "call:cancel",
  CALL_CANCELLED: "call:cancelled",
  CALL_BUSY: "call:busy",
  CALL_END: "call:end",
  CALL_ENDED: "call:ended",
  CALL_CONNECTED: "call:connected",
  CALL_PARTICIPANT_DISCONNECTED: "call:participant-disconnected",
  GROUP_CALL_START: "group-call:start",
  GROUP_CALL_INCOMING: "group-call:incoming",
  GROUP_CALL_JOIN: "group-call:join",
  GROUP_CALL_LEAVE: "group-call:leave",
  GROUP_CALL_PARTICIPANT_JOINED: "group-call:participant-joined",
  GROUP_CALL_PARTICIPANT_LEFT: "group-call:participant-left",
  GROUP_CALL_OFFER: "group-call:offer",
  GROUP_CALL_ANSWER: "group-call:answer",
  GROUP_CALL_ICE_CANDIDATE: "group-call:ice-candidate",
  GROUP_CALL_MUTE: "group-call:mute",
  GROUP_CALL_CAMERA: "group-call:camera",
  GROUP_CALL_END: "group-call:end",
  GROUP_CALL_PARTICIPANT_UPDATE: "group-call:participant-update",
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

export type ConversationDeletedPayload = {
  conversationId: string;
  deletedBy: string;
};

export type ConversationRequestUpdatedPayload = {
  conversationId: string;
  requestStatus: MessageRequestStatus;
  relationshipStatus?: RelationshipStatus;
  blockedBy?: string | null;
  updatedBy: string;
};

export type ConversationMuteUpdatedPayload = {
  conversationId: string;
  muted: boolean;
};

export type RelationshipUpdatedPayload = {
  userOneId: string;
  userTwoId: string;
  relationshipStatus: RelationshipStatus;
  requestStatus: MessageRequestStatus;
  blockedBy: string | null;
  conversationIds: string[];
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

export type CallIncomingPayload = {
  call: CallRecord;
  caller: CallParticipantProfile;
};

export type CallOutgoingPayload = {
  call: CallRecord;
  receiver: CallParticipantProfile;
};

export type CallStateEventPayload = {
  callId: string;
  conversationId: string;
  call: CallRecord;
  acceptedBy?: string;
  rejectedBy?: string;
  cancelledBy?: string;
  endedBy?: string;
  receiverId?: string;
  reason?: string;
  roomName?: string;
  token?: string;
  livekitUrl?: string;
};

export type CallAcceptAckPayload = {
  call: CallRecord;
  roomName: string;
  token: string;
  livekitUrl: string;
};

export type CallSdpPayload = {
  callId: string;
  sdp: RTCSessionDescriptionInit;
  fromUserId: string;
};

export type CallIceCandidatePayload = {
  callId: string;
  candidate: RTCIceCandidateInit;
  fromUserId: string;
};

export type CallParticipantDisconnectedPayload = {
  callId: string;
  userId: string;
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

export function connectSocket(token?: string): Socket {
  const socket = getSocket();
  if (token) {
    socket.auth = { token };
  }
  if (!socket.connected) {
    socket.connect();
  }
  return socket;
}

export function disconnectSocket(): void {
  if (socketInstance) {
    socketInstance.auth = {};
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

export function leaveConversationRoom(conversationId: string): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.CONVERSATION_LEAVE, { conversationId });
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

export function emitCallInitiate(
  payload: { conversationId: string; callType: CallType },
  ack?: (response: SocketAck<CallRecord>) => void
): void {
  const socket = getSocket();
  socket.emit(SOCKET_EVENTS.CALL_INITIATE, payload, ack);
}

export function emitCallAccept(
  callId: string,
  ack?: (response: SocketAck<CallAcceptAckPayload>) => void
): void {
  const socket = getSocket();
  socket.emit(SOCKET_EVENTS.CALL_ACCEPT, { callId }, ack);
}

export function emitCallReject(
  callId: string,
  ack?: (response: SocketAck<CallRecord>) => void
): void {
  const socket = getSocket();
  socket.emit(SOCKET_EVENTS.CALL_REJECT, { callId }, ack);
}

export function emitCallCancel(
  callId: string,
  ack?: (response: SocketAck<CallRecord>) => void
): void {
  const socket = getSocket();
  socket.emit(SOCKET_EVENTS.CALL_CANCEL, { callId }, ack);
}

export function emitCallEnd(
  callId: string,
  reason: "completed" | "failed" = "completed",
  ack?: (response: SocketAck<CallRecord>) => void
): void {
  const socket = getSocket();
  socket.emit(SOCKET_EVENTS.CALL_END, { callId, reason }, ack);
}

export function emitCallRinging(callId: string): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.CALL_RINGING, { callId });
  }
}

export function emitCallConnected(callId: string): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.CALL_CONNECTED, { callId });
  }
}

export type GroupCallIncomingPayload = {
  call: CallRecord;
  summary: ActiveGroupCallSummary;
  caller: GroupCallParticipant;
};

export type GroupCallJoinAckData = {
  summary: ActiveGroupCallSummary;
  existingParticipants: GroupCallParticipant[];
  self: GroupCallParticipant;
  token: string;
  livekitUrl: string;
  roomName: string;
};

export type GroupCallParticipantJoinedPayload = {
  callId: string;
  conversationId: string;
  participant: GroupCallParticipant;
  summary: ActiveGroupCallSummary;
};

export type GroupCallParticipantLeftPayload = {
  callId: string;
  conversationId: string;
  userId: string;
  participants: GroupCallParticipant[];
  summary: ActiveGroupCallSummary | null;
};

export type GroupCallParticipantUpdatePayload = {
  callId: string;
  conversationId: string;
  participant?: GroupCallParticipant;
  summary: ActiveGroupCallSummary | null;
};

export type GroupCallRelaySdpPayload = {
  callId: string;
  fromUserId: string;
  sdp: RTCSessionDescriptionInit;
};

export type GroupCallRelayIcePayload = {
  callId: string;
  fromUserId: string;
  candidate: RTCIceCandidateInit;
};

export type GroupCallMediaTogglePayload = {
  callId: string;
  userId: string;
  isMuted?: boolean;
  isCameraOff?: boolean;
  participant: GroupCallParticipant;
};

export type GroupCallEndedPayload = {
  callId: string;
  conversationId: string;
  call?: CallRecord;
  endedBy: string;
};

export function emitGroupCallStart(
  payload: { conversationId: string; callType: CallType },
  ack?: (
    response: SocketAck<{
      call: CallRecord;
      summary: ActiveGroupCallSummary;
      token: string;
      livekitUrl: string;
      roomName: string;
    }>
  ) => void
): void {
  const socket = getSocket();
  socket.emit(SOCKET_EVENTS.GROUP_CALL_START, payload, ack);
}

export function emitGroupCallJoin(
  payload: { callId?: string; conversationId?: string },
  ack?: (response: SocketAck<GroupCallJoinAckData>) => void
): void {
  const socket = getSocket();
  socket.emit(SOCKET_EVENTS.GROUP_CALL_JOIN, payload, ack);
}

export function emitGroupCallLeave(
  callId: string,
  ack?: (response: SocketAck<unknown>) => void
): void {
  const socket = getSocket();
  socket.emit(SOCKET_EVENTS.GROUP_CALL_LEAVE, { callId }, ack);
}

export function emitGroupCallEnd(
  callId: string,
  ack?: (response: SocketAck<CallRecord>) => void
): void {
  const socket = getSocket();
  socket.emit(SOCKET_EVENTS.GROUP_CALL_END, { callId }, ack);
}

export function emitGroupCallOffer(
  callId: string,
  targetUserId: string,
  sdp: RTCSessionDescriptionInit
): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.GROUP_CALL_OFFER, { callId, targetUserId, sdp });
  }
}

export function emitGroupCallAnswer(
  callId: string,
  targetUserId: string,
  sdp: RTCSessionDescriptionInit
): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.GROUP_CALL_ANSWER, { callId, targetUserId, sdp });
  }
}

export function emitGroupCallIceCandidate(
  callId: string,
  targetUserId: string,
  candidate: RTCIceCandidateInit
): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.GROUP_CALL_ICE_CANDIDATE, {
      callId,
      targetUserId,
      candidate,
    });
  }
}

export function emitGroupCallMute(callId: string, isMuted: boolean): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.GROUP_CALL_MUTE, { callId, isMuted });
  }
}

export function emitGroupCallCamera(callId: string, isCameraOff: boolean): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.GROUP_CALL_CAMERA, { callId, isCameraOff });
  }
}

export type StatusReactionUpdatedPayload = {
  statusId: string;
  reactionCount: number;
  userId: string;
  reacted: boolean;
};

export function onStatusReactionUpdated(
  handler: (payload: StatusReactionUpdatedPayload) => void
): () => void {
  const socket = getSocket();
  socket.on(SOCKET_EVENTS.STATUS_REACTION_UPDATED, handler);
  return () => {
    socket.off(SOCKET_EVENTS.STATUS_REACTION_UPDATED, handler);
  };
}

export function emitGroupCallParticipantUpdate(
  callId: string,
  patch: {
    connectionStatus?: GroupCallConnectionStatus;
    isSpeaking?: boolean;
  }
): void {
  const socket = getSocket();
  if (socket.connected) {
    socket.emit(SOCKET_EVENTS.GROUP_CALL_PARTICIPANT_UPDATE, {
      callId,
      ...patch,
    });
  }
}
