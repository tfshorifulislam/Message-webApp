"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { AlertCircle, X } from "lucide-react";

import { useAuth } from "@/components/providers/AuthProvider";
import { CallinkMark } from "@/components/brand/CallinkLogo";
import ChatRightPannel from "./ChatRightPannel";
import ChatInitPage from "./ChatInitPage";
import ChatSarchModal from "./ChatSarchModal";
import ChatConversationView from "./ChatConversationView";
import CreateGroupModal from "./CreateGroupModal";
import ConversationDetailsSidebar from "./ConversationDetailsSidebar";
import ForwardMessageModal from "./ForwardMessageModal";
import PrivacySettingsModal from "./PrivacySettingsModal";
import SecurityDevicesModal from "./SecurityDevicesModal";
import StarredMessagesModal from "./StarredMessagesModal";
import StatusFeed from "../status/StatusFeed";
import { E2eeManager, getE2eeManager } from "@/lib/e2ee/e2eeManager";
import { encryptMediaBlob } from "@/lib/e2ee/mediaCrypto";
import { useWebRTCCall } from "@/hooks/useWebRTCCall";
import { useGroupWebRTCCall } from "@/hooks/useGroupWebRTCCall";
import { notificationSounds } from "@/lib/audio/notificationSounds";
import { shouldPlayIncomingMessageSound } from "@/lib/conversationMute";
import {
  countMessageChars,
  getCallDisabledReasonForChat,
  getOutgoingRequestQuota,
  isIncomingMessageRequest,
  isOutgoingMessageRequest,
  MESSAGE_REQUEST_MAX_CHARS,
  MESSAGE_REQUEST_MAX_MESSAGES,
} from "@/lib/messageRequest";

const CallOverlay = dynamic(() => import("./CallOverlay"), { ssr: false });
const GroupCallOverlay = dynamic(() => import("./GroupCallOverlay"), {
  ssr: false,
});

import {
  acceptMessageRequest,
  ApiError,
  archiveConversation,
  blockUser,
  createConversation,
  deleteConversation,
  deleteGroup,
  deleteMessage,
  editMessage,
  forwardMessage,
  getConversation,
  getConversationCalls,
  getConversationParticipants,
  getMessages,
  getSocketAuthToken,
  getUserByUsername,
  leaveGroup,
  listConversations,
  markConversationRead,
  muteConversation,
  pinConversation,
  pinMessage,
  rejectMessageRequest,
  reportUser,
  resolveStatusImageUrl,
  sendMessage,
  sendVoiceMessage,
  setDisappearingMessages,
  shareStatus,
  starMessage,
  toggleMessageReaction,
  unblockUser,
  unstarMessage,
  updateMyProfile,
  updateMySettings,
  uploadAttachmentFile,
  uploadAttachmentFileDirect,
} from "@/lib/api";
import {
  connectSocket,
  disconnectSocket,
  emitMessageRead,
  emitMessageSend,
  emitTypingStart,
  emitTypingStop,
  getSocket,
  joinConversationRoom,
  leaveConversationRoom,
  SOCKET_EVENTS,
  type ConversationDeletedPayload,
  type ConversationMuteUpdatedPayload,
  type ConversationReadPayload,
  type ConversationRequestUpdatedPayload,
  type GroupMemberAddedPayload,
  type GroupMemberRemovedPayload,
  type GroupMemberRoleUpdatedPayload,
  type GroupUpdatedPayload,
  type MessageDeletedPayload,
  type MessageStatusPayload,
  type RelationshipUpdatedPayload,
  type TypingPayload,
  type UserOfflinePayload,
  type UserOnlinePayload,
} from "@/lib/socket";

import type {
  AttachmentDraftPayload,
  CallRecord,
  CallType,
  Chat,
  ConversationParticipant,
  Message,
  PublicUser,
  StatusItem,
  UserPrivacySettings,
  VoiceDraftPayload,
} from "@/types/chat";

const DEFAULT_SETTINGS: UserPrivacySettings = {
  showLastSeen: true,
  showOnlineStatus: true,
  showReadReceipts: true,
  soundsEnabled: true,
  desktopNotifications: true,
  previewText: true,
};

function upsertMessageList(list: Message[], incoming: Message): Message[] {
  const index = list.findIndex((m) => m.id === incoming.id);
  if (index !== -1) {
    const next = [...list];
    next[index] = {
      ...incoming,
      clientKey: incoming.clientKey ?? list[index].clientKey,
    };
    return next;
  }

  // Reconcile an in-flight optimistic message if Socket.IO MESSAGE_NEW arrives before the ack
  if (!incoming.id.startsWith("temp-")) {
    const tempIndex = list.findIndex(
      (m) =>
        m.id.startsWith("temp-") &&
        m.status === "sending" &&
        m.senderId === incoming.senderId &&
        m.messageType === incoming.messageType &&
        m.content === incoming.content &&
        (m.replyToId ?? null) === (incoming.replyToId ?? null)
    );
    if (tempIndex !== -1) {
      const next = [...list];
      next[tempIndex] = {
        ...incoming,
        clientKey: list[tempIndex].clientKey ?? list[tempIndex].id,
      };
      return next;
    }
  }

  return [...list, incoming];
}

const ChatLayout = ({
  initialCenterView = "chat",
}: {
  initialCenterView?: "chat" | "status";
}) => {
  const router = useRouter();
  const {
    status: authStatus,
    user: currentUser,
    error: authError,
    setUser: setCurrentUser,
    logout: authLogout,
  } = useAuth();
  const redirectedToLoginRef = useRef(false);

  const [open, setOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [conversationDetailsOpen, setConversationDetailsOpen] = useState(false);

  const [selectedChat, setSelectedChat] = useState<Chat | null>(null);
  const [statusActive, setStatusActive] = useState(
    initialCenterView === "status"
  );
  const [targetStatusId, setTargetStatusId] = useState<string | null>(null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [isLoadingChats, setIsLoadingChats] = useState(true);
  const [messages, setMessages] = useState<Record<string, Message[]>>({});
  const [messagePagination, setMessagePagination] = useState<
    Record<string, { page: number; totalPages: number }>
  >({});
  const [loadingOlderFor, setLoadingOlderFor] = useState<string | null>(null);
  const [participantsByConversation, setParticipantsByConversation] = useState<
    Record<string, ConversationParticipant[]>
  >({});
  const [callsByConversation, setCallsByConversation] = useState<
    Record<string, CallRecord[]>
  >({});
  const [loadingMessagesFor, setLoadingMessagesFor] = useState<string | null>(
    null
  );
  const [typingByConversation, setTypingByConversation] = useState<
    Record<string, Record<string, string>>
  >({});
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [forwardingMessage, setForwardingMessage] = useState<Message | null>(null);
  const [starredModalOpen, setStarredModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const e2eeRef = useRef<E2eeManager | null>(null);
  const [draftsByConversation, setDraftsByConversation] = useState<
    Record<string, string>
  >(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.localStorage.getItem("callink:drafts");
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });
  const [wallpaperId, setWallpaperId] = useState<string>(() => {
    if (typeof window === "undefined") return "default";
    return window.localStorage.getItem("callink:wallpaper") || "default";
  });

  const selectedChatIdRef = useRef<string | null>(null);
  const currentUserIdRef = useRef<string | null>(null);
  const chatsRef = useRef<Chat[]>([]);
  const countedRequestMsgIdsRef = useRef<Set<string>>(new Set());

  const decryptMessageIfNeeded = useCallback(async (msg: Message): Promise<Message> => {
    const manager =
      e2eeRef.current ??
      (currentUserIdRef.current ? getE2eeManager(currentUserIdRef.current) : null);
    if (
      !manager ||
      !msg.isEncrypted ||
      msg.deletedAt ||
      !msg.encryptedEnvelopes ||
      msg.encryptedEnvelopes.length === 0
    ) {
      return msg;
    }

    try {
      const payload = await manager.decryptEnvelopes(
        msg.senderId,
        msg.senderDeviceId,
        msg.encryptedEnvelopes,
        msg.id
      );
      if (payload.kind === "text") {
        return {
          ...msg,
          content: payload.text,
          sharedStatus: payload.sharedStatus ?? null,
        };
      }
      if (payload.kind === "media") {
        return {
          ...msg,
          content: payload.caption || "",
          encryptedMedia: payload.media,
          sharedStatus: payload.sharedStatus ?? null,
        };
      }
      if (payload.kind === "sender_key_distribution") {
        return { ...msg, content: "🔐 Encrypted group key updated" };
      }
      return msg;
    } catch (err) {
      return {
        ...msg,
        content: "🔒 Unable to decrypt message on this device",
        decryptionError:
          err instanceof Error ? err.message : "Decryption failed",
      };
    }
  }, []);

  useEffect(() => {
    if (authStatus !== "authenticated" || !currentUser?.id) {
      e2eeRef.current = null;
      return;
    }
    const manager = getE2eeManager(currentUser.id);
    e2eeRef.current = manager;
    void manager
      .ensureInitialized("Callink Web")
      .then(() => manager.replenishPreKeysIfLow())
      .catch((err) => {
        console.warn("[E2EE] Initialization deferred:", err);
      });
  }, [authStatus, currentUser?.id]);

  const mutedConversationIds = useMemo(
    () => new Set(chats.filter((c) => c.muted).map((c) => c.id)),
    [chats]
  );

  const removeConversationFromState = useCallback((conversationId: string) => {
    leaveConversationRoom(conversationId);

    setChats((prev) => prev.filter((chat) => chat.id !== conversationId));
    setMessages((prev) => {
      const next = { ...prev };
      delete next[conversationId];
      return next;
    });
    setMessagePagination((prev) => {
      const next = { ...prev };
      delete next[conversationId];
      return next;
    });
    setParticipantsByConversation((prev) => {
      const next = { ...prev };
      delete next[conversationId];
      return next;
    });
    setCallsByConversation((prev) => {
      const next = { ...prev };
      delete next[conversationId];
      return next;
    });
    setTypingByConversation((prev) => {
      const next = { ...prev };
      delete next[conversationId];
      return next;
    });
    setLoadingOlderFor((curr) => (curr === conversationId ? null : curr));
    setLoadingMessagesFor((curr) => (curr === conversationId ? null : curr));

    setSelectedChat((prev) => (prev && prev.id === conversationId ? null : prev));
    setConversationDetailsOpen(false);
    setReplyingTo((prev) =>
      prev && prev.conversationId === conversationId ? null : prev
    );
  }, []);

  const handleCallRecordFinalized = useCallback((call: CallRecord) => {
    setCallsByConversation((prev) => {
      const existing = prev[call.conversationId] ?? [];
      const filtered = existing.filter((c) => c.id !== call.id);
      return {
        ...prev,
        [call.conversationId]: [call, ...filtered],
      };
    });
  }, []);

  const webRtcCall = useWebRTCCall({
    currentUserId: currentUser?.id ?? null,
    onCallRecordFinalized: handleCallRecordFinalized,
    mutedConversationIds,
  });

  const groupCall = useGroupWebRTCCall({
    currentUserId: currentUser?.id ?? null,
    onCallRecordFinalized: handleCallRecordFinalized,
    mutedConversationIds,
  });

  const callErrorBanner =
    webRtcCall.callError && webRtcCall.callState === "idle"
      ? webRtcCall.callError
      : groupCall.callError && groupCall.groupCallState === "idle"
        ? groupCall.callError
        : null;
  const activeErrorBanner = errorBanner ?? callErrorBanner;

  useEffect(() => {
    selectedChatIdRef.current = selectedChat?.id ?? null;
  }, [selectedChat]);

  useEffect(() => {
    currentUserIdRef.current = currentUser?.id ?? null;
  }, [currentUser]);

  useEffect(() => {
    chatsRef.current = chats;
  }, [chats]);

  // 1. Handle auth state machine redirects and load initial conversations
  useEffect(() => {
    if (authStatus === "loading") {
      return;
    }

    if (authStatus === "unauthenticated") {
      if (!redirectedToLoginRef.current) {
        redirectedToLoginRef.current = true;
        router.replace("/login");
      }
      return;
    }

    redirectedToLoginRef.current = false;
    let cancelled = false;

    async function loadInitialConversations() {
      try {
        const { items } = await listConversations({ limit: 50 });
        if (!cancelled) {
          setChats(items);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          setCurrentUser(null);
          return;
        }
        setErrorBanner(
          err instanceof Error ? err.message : "Failed to load chat session"
        );
      } finally {
        if (!cancelled) {
          setIsLoadingChats(false);
        }
      }
    }

    void loadInitialConversations();

    return () => {
      cancelled = true;
    };
  }, [authStatus, router, setCurrentUser]);

  // 2. Connect Socket.IO once authenticated (using short-lived in-memory handshake token)
  useEffect(() => {
    if (!currentUser) return;

    let cancelled = false;
    const socket = getSocket();
    notificationSounds.syncFromStorage();
    notificationSounds.attachPassiveUnlock();

    const connectWithToken = async () => {
      try {
        const token = await getSocketAuthToken();
        if (!cancelled) {
          connectSocket(token);
        }
      } catch {
        if (!cancelled) {
          connectSocket();
        }
      }
    };

    const handleConnect = () => {
      if (selectedChatIdRef.current) {
        joinConversationRoom(selectedChatIdRef.current);
      }
    };

    const handleConnectError = (err: Error) => {
      const msg = err?.message?.toLowerCase() ?? "";
      if (!msg.includes("auth") && !msg.includes("token")) {
        return;
      }
      void getSocketAuthToken()
        .then((token) => {
          if (!cancelled) {
            socket.auth = { token };
          }
        })
        .catch(() => {});
    };

    void connectWithToken();

    const handleNewMessage = (incoming: Message) => {
      void decryptMessageIfNeeded(incoming).then((decrypted) => {
        setMessages((prev) => {
          const existing = prev[decrypted.conversationId] ?? [];
          return {
            ...prev,
            [decrypted.conversationId]: upsertMessageList(existing, decrypted),
          };
        });
      });

      const isCurrentChat =
        selectedChatIdRef.current === incoming.conversationId;
      const isFromOther =
        Boolean(currentUserIdRef.current) &&
        incoming.senderId !== currentUserIdRef.current;

      const knownChat = chatsRef.current.find(
        (c) => c.id === incoming.conversationId
      );

      if (isFromOther && !incoming.deletedAt) {
        if (knownChat) {
          if (
            shouldPlayIncomingMessageSound({
              isFromOther,
              deletedAt: incoming.deletedAt,
              muted: Boolean(knownChat.muted),
            })
          ) {
            notificationSounds.playIncoming(incoming.id);
          } else {
            notificationSounds.markSeen(incoming.id, "incoming");
          }
        }
      }

      if (isCurrentChat && isFromOther) {
        emitMessageRead(incoming.id);
      }

      const shouldCountForRequest = !countedRequestMsgIdsRef.current.has(
        incoming.id
      );
      if (shouldCountForRequest) {
        countedRequestMsgIdsRef.current.add(incoming.id);
      }
      const incomingCharCount =
        incoming.messageType === "voice"
          ? 0
          : countMessageChars(incoming.content);

      setChats((prev) => {
        const exists = prev.some((c) => c.id === incoming.conversationId);
        if (!exists) {
          void getConversation(incoming.conversationId)
            .then((conv) => {
              if (isFromOther && !incoming.deletedAt) {
                if (
                  shouldPlayIncomingMessageSound({
                    isFromOther,
                    deletedAt: incoming.deletedAt,
                    muted: Boolean(conv.muted),
                  })
                ) {
                  notificationSounds.playIncoming(incoming.id);
                } else {
                  notificationSounds.markSeen(incoming.id, "incoming");
                }
              }
              setChats((curr) =>
                curr.some((c) => c.id === conv.id) ? curr : [conv, ...curr]
              );
            })
            .catch(() => {});
          return prev;
        }

        return prev.map((chat) => {
          if (chat.id !== incoming.conversationId) return chat;
          const isPendingInitiatorMsg =
            shouldCountForRequest &&
            chat.type === "private" &&
            chat.requestStatus === "pending" &&
            incoming.senderId === chat.requestInitiatorId;
          return {
            ...chat,
            lastMessage: incoming.deletedAt
              ? "Message deleted"
              : incoming.content,
            lastMessageAt: incoming.createdAt,
            unreadCount:
              isCurrentChat || !isFromOther ? 0 : chat.unreadCount + 1,
            requestMessageCount: isPendingInitiatorMsg
              ? (chat.requestMessageCount ?? 0) + 1
              : chat.requestMessageCount,
            requestCharCount: isPendingInitiatorMsg
              ? (chat.requestCharCount ?? 0) + incomingCharCount
              : chat.requestCharCount,
          };
        });
      });

      setSelectedChat((prev) => {
        if (!prev || prev.id !== incoming.conversationId) return prev;
        const isPendingInitiatorMsg =
          shouldCountForRequest &&
          prev.type === "private" &&
          prev.requestStatus === "pending" &&
          incoming.senderId === prev.requestInitiatorId;
        if (!isPendingInitiatorMsg) return prev;
        return {
          ...prev,
          requestMessageCount: (prev.requestMessageCount ?? 0) + 1,
          requestCharCount: (prev.requestCharCount ?? 0) + incomingCharCount,
        };
      });
    };

    const handleMessageUpdated = (updated: Message) => {
      setMessages((prev) => {
        const list = prev[updated.conversationId];
        if (!list) return prev;
        return {
          ...prev,
          [updated.conversationId]: list.map((m) =>
            m.id === updated.id ? updated : m
          ),
        };
      });
    };

    const handleMessageDeleted = (payload: MessageDeletedPayload) => {
      setMessages((prev) => {
        const list = prev[payload.conversationId];
        if (!list) return prev;
        return {
          ...prev,
          [payload.conversationId]: list.map((m) =>
            m.id === payload.id
              ? {
                  ...m,
                  content: "This message was deleted",
                  deletedAt: payload.deletedAt,
                }
              : m
          ),
        };
      });
    };

    const handleMessageStatus = (payload: MessageStatusPayload) => {
      setMessages((prev) => {
        const list = prev[payload.conversationId];
        if (!list) return prev;
        return {
          ...prev,
          [payload.conversationId]: list.map((m) => {
            if (m.id !== payload.messageId) return m;
            if (m.status === "read") return m;
            return { ...m, status: payload.status };
          }),
        };
      });
    };

    const handleConversationRead = (payload: ConversationReadPayload) => {
      const idSet = new Set(payload.messageIds);
      setMessages((prev) => {
        const list = prev[payload.conversationId];
        if (!list) return prev;
        return {
          ...prev,
          [payload.conversationId]: list.map((m) =>
            idSet.has(m.id) ? { ...m, status: "read" } : m
          ),
        };
      });
    };

    const handleTypingStart = (payload: TypingPayload) => {
      if (payload.userId === currentUserIdRef.current) return;
      setTypingByConversation((prev) => ({
        ...prev,
        [payload.conversationId]: {
          ...(prev[payload.conversationId] ?? {}),
          [payload.userId]: payload.userName || "Someone",
        },
      }));
    };

    const handleTypingStop = (payload: TypingPayload) => {
      if (payload.userId === currentUserIdRef.current) return;
      setTypingByConversation((prev) => {
        const current = prev[payload.conversationId];
        if (!current) return prev;
        const next = { ...current };
        delete next[payload.userId];
        return {
          ...prev,
          [payload.conversationId]: next,
        };
      });
    };

    const handleUserOnline = (payload: UserOnlinePayload) => {
      setChats((prev) =>
        prev.map((chat) =>
          chat.participant?.id === payload.userId &&
          chat.relationshipStatus !== "blocked" &&
          chat.requestStatus !== "rejected"
            ? {
                ...chat,
                online: true,
                participant: { ...chat.participant, online: true },
              }
            : chat
        )
      );
      setSelectedChat((prev) =>
        prev &&
        prev.participant?.id === payload.userId &&
        prev.relationshipStatus !== "blocked" &&
        prev.requestStatus !== "rejected"
          ? {
              ...prev,
              online: true,
              participant: { ...prev.participant, online: true },
            }
          : prev
      );
      setParticipantsByConversation((prev) => {
        const next: Record<string, ConversationParticipant[]> = {};
        for (const [convId, list] of Object.entries(prev)) {
          next[convId] = list.map((p) =>
            p.id === payload.userId ? { ...p, online: true } : p
          );
        }
        return next;
      });
    };

    const handleUserOffline = (payload: UserOfflinePayload) => {
      setChats((prev) =>
        prev.map((chat) =>
          chat.participant?.id === payload.userId &&
          chat.relationshipStatus !== "blocked" &&
          chat.requestStatus !== "rejected"
            ? {
                ...chat,
                online: false,
                participant: {
                  ...chat.participant,
                  online: false,
                  lastSeen: payload.lastSeen,
                },
              }
            : chat
        )
      );
      setSelectedChat((prev) =>
        prev &&
        prev.participant?.id === payload.userId &&
        prev.relationshipStatus !== "blocked" &&
        prev.requestStatus !== "rejected"
          ? {
              ...prev,
              online: false,
              participant: {
                ...prev.participant,
                online: false,
                lastSeen: payload.lastSeen,
              },
            }
          : prev
      );
      setParticipantsByConversation((prev) => {
        const next: Record<string, ConversationParticipant[]> = {};
        for (const [convId, list] of Object.entries(prev)) {
          next[convId] = list.map((p) =>
            p.id === payload.userId
              ? { ...p, online: false, lastSeen: payload.lastSeen }
              : p
          );
        }
        return next;
      });
    };

    const handleGroupUpdated = (payload: GroupUpdatedPayload) => {
      setChats((prev) => {
        const exists = prev.some((c) => c.id === payload.conversationId);
        if (!exists) {
          return [payload.conversation, ...prev];
        }
        return prev.map((c) =>
          c.id === payload.conversationId
            ? { ...c, ...payload.conversation, pinned: c.pinned }
            : c
        );
      });
      setSelectedChat((prev) =>
        prev && prev.id === payload.conversationId
          ? { ...prev, ...payload.conversation, pinned: prev.pinned }
          : prev
      );
    };

    const handleGroupMemberAdded = (payload: GroupMemberAddedPayload) => {
      setParticipantsByConversation((prev) => ({
        ...prev,
        [payload.conversationId]: payload.participants,
      }));
      setChats((prev) =>
        prev.map((c) =>
          c.id === payload.conversationId
            ? { ...c, memberCount: payload.participants.length }
            : c
        )
      );
      setSelectedChat((prev) =>
        prev && prev.id === payload.conversationId
          ? { ...prev, memberCount: payload.participants.length }
          : prev
      );
    };

    const handleGroupMemberRemoved = (payload: GroupMemberRemovedPayload) => {
      void e2eeRef.current?.rotateGroupSenderKey(payload.conversationId);
      const removedSelf = payload.userId === currentUserIdRef.current;
      if (removedSelf || payload.groupDeleted) {
        setChats((prev) =>
          prev.filter((c) => c.id !== payload.conversationId)
        );
        setSelectedChat((prev) =>
          prev && prev.id === payload.conversationId ? null : prev
        );
        setConversationDetailsOpen(false);
        return;
      }

      setParticipantsByConversation((prev) => {
        const list = prev[payload.conversationId];
        if (!list) return prev;
        const filtered = list.filter((p) => p.id !== payload.userId);
        return { ...prev, [payload.conversationId]: filtered };
      });
      setChats((prev) =>
        prev.map((c) =>
          c.id === payload.conversationId
            ? { ...c, memberCount: Math.max(0, c.memberCount - 1) }
            : c
        )
      );
      setSelectedChat((prev) =>
        prev && prev.id === payload.conversationId
          ? { ...prev, memberCount: Math.max(0, prev.memberCount - 1) }
          : prev
      );
    };

    const handleGroupMemberRoleUpdated = (
      payload: GroupMemberRoleUpdatedPayload
    ) => {
      setParticipantsByConversation((prev) => {
        const list = prev[payload.conversationId];
        if (!list) return prev;
        return {
          ...prev,
          [payload.conversationId]: list.map((p) =>
            p.id === payload.userId ? { ...p, role: payload.role } : p
          ),
        };
      });

      if (payload.userId === currentUserIdRef.current) {
        setChats((prev) =>
          prev.map((c) =>
            c.id === payload.conversationId
              ? { ...c, currentUserRole: payload.role }
              : c
          )
        );
        setSelectedChat((prev) =>
          prev && prev.id === payload.conversationId
            ? { ...prev, currentUserRole: payload.role }
            : prev
        );
      }
    };

    const handleConversationDeleted = (payload: ConversationDeletedPayload) => {
      removeConversationFromState(payload.conversationId);
    };

    const handleConversationRequestUpdated = (
      payload: ConversationRequestUpdatedPayload
    ) => {
      if (
        payload.requestStatus === "rejected" &&
        payload.updatedBy === currentUserIdRef.current
      ) {
        removeConversationFromState(payload.conversationId);
        return;
      }

      setChats((prev) =>
        prev.map((chat) =>
          chat.id === payload.conversationId
            ? {
                ...chat,
                requestStatus: payload.requestStatus,
                relationshipStatus:
                  payload.relationshipStatus ??
                  (payload.requestStatus === "rejected"
                    ? "blocked"
                    : payload.requestStatus),
                blockedBy:
                  payload.blockedBy !== undefined
                    ? payload.blockedBy
                    : payload.requestStatus === "rejected"
                      ? payload.updatedBy
                      : null,
              }
            : chat
        )
      );
      setSelectedChat((prev) =>
        prev && prev.id === payload.conversationId
          ? {
              ...prev,
              requestStatus: payload.requestStatus,
              relationshipStatus:
                payload.relationshipStatus ??
                (payload.requestStatus === "rejected"
                  ? "blocked"
                  : payload.requestStatus),
              blockedBy:
                payload.blockedBy !== undefined
                  ? payload.blockedBy
                  : payload.requestStatus === "rejected"
                    ? payload.updatedBy
                    : null,
            }
          : prev
      );
    };

    const handleRelationshipUpdated = (payload: RelationshipUpdatedPayload) => {
      const myId = currentUserIdRef.current;
      const otherUserId =
        payload.userOneId === myId
          ? payload.userTwoId
          : payload.userTwoId === myId
            ? payload.userOneId
            : null;
      const isBlocked = payload.relationshipStatus === "blocked";

      const matchesChat = (chat: Chat) =>
        payload.conversationIds.includes(chat.id) ||
        (chat.type === "private" &&
          Boolean(otherUserId && chat.participant?.id === otherUserId));

      const patchChat = (chat: Chat): Chat => {
        if (!matchesChat(chat)) return chat;
        return {
          ...chat,
          relationshipStatus: payload.relationshipStatus,
          requestStatus: payload.requestStatus,
          blockedBy: payload.blockedBy,
          online: isBlocked ? false : chat.online,
          participant: chat.participant
            ? {
                ...chat.participant,
                online: isBlocked ? false : chat.participant.online,
                lastSeen: isBlocked ? null : chat.participant.lastSeen,
              }
            : null,
        };
      };

      setChats((prev) => prev.map(patchChat));
      setSelectedChat((prev) => (prev ? patchChat(prev) : prev));

      if (isBlocked) {
        setTypingByConversation((prev) => {
          const next = { ...prev };
          for (const convId of payload.conversationIds) {
            delete next[convId];
          }
          return next;
        });
      }

      if (otherUserId) {
        setParticipantsByConversation((prev) => {
          const next: Record<string, ConversationParticipant[]> = {};
          for (const [convId, list] of Object.entries(prev)) {
            next[convId] = list.map((p) =>
              p.id === otherUserId
                ? {
                    ...p,
                    online: isBlocked ? false : p.online,
                    lastSeen: isBlocked ? null : p.lastSeen,
                  }
                : p
            );
          }
          return next;
        });
      }

      if (!isBlocked) {
        for (const convId of payload.conversationIds) {
          void getConversation(convId)
            .then((refreshed) => {
              setChats((prev) =>
                prev.map((c) => (c.id === refreshed.id ? refreshed : c))
              );
              setSelectedChat((prev) =>
                prev && prev.id === refreshed.id ? refreshed : prev
              );
            })
            .catch(() => {});
        }
      }
    };

    const handleConversationMuteUpdated = (
      payload: ConversationMuteUpdatedPayload
    ) => {
      setChats((prev) =>
        prev.map((chat) =>
          chat.id === payload.conversationId
            ? { ...chat, muted: payload.muted }
            : chat
        )
      );
      setSelectedChat((prev) =>
        prev && prev.id === payload.conversationId
          ? { ...prev, muted: payload.muted }
          : prev
      );
    };

    const handleReactionUpdated = (payload: {
      messageId: string;
      conversationId: string;
      reactions: { emoji: string; count: number; userIds: string[] }[];
    }) => {
      const uid = currentUserIdRef.current ?? "";
      const mapped = payload.reactions.map((r) => ({
        ...r,
        reactedByMe: r.userIds.includes(uid),
      }));
      setMessages((prev) => ({
        ...prev,
        [payload.conversationId]: (prev[payload.conversationId] ?? []).map((m) =>
          m.id === payload.messageId ? { ...m, reactions: mapped } : m
        ),
      }));
    };

    const handlePinUpdated = (payload: {
      messageId: string;
      conversationId: string;
      isPinned: boolean;
      pinnedBy: string | null;
      pinnedAt: string | null;
    }) => {
      setMessages((prev) => ({
        ...prev,
        [payload.conversationId]: (prev[payload.conversationId] ?? []).map((m) =>
          m.id === payload.messageId
            ? {
                ...m,
                isPinned: payload.isPinned,
                pinnedBy: payload.pinnedBy,
                pinnedAt: payload.pinnedAt,
              }
            : m
        ),
      }));
    };

    const handleArchiveUpdated = (payload: {
      conversationId: string;
      archived: boolean;
    }) => {
      setChats((prev) =>
        prev.map((c) =>
          c.id === payload.conversationId
            ? { ...c, archived: payload.archived }
            : c
        )
      );
      setSelectedChat((prev) =>
        prev && prev.id === payload.conversationId
          ? { ...prev, archived: payload.archived }
          : prev
      );
    };

    const handleDisappearingUpdated = (payload: {
      conversationId: string;
      disappearingTtlSeconds: number | null;
    }) => {
      setChats((prev) =>
        prev.map((c) =>
          c.id === payload.conversationId
            ? { ...c, disappearingTtlSeconds: payload.disappearingTtlSeconds }
            : c
        )
      );
      setSelectedChat((prev) =>
        prev && prev.id === payload.conversationId
          ? { ...prev, disappearingTtlSeconds: payload.disappearingTtlSeconds }
          : prev
      );
    };

    const handleDeviceRevoked = (payload: {
      userId: string;
      deviceId: number;
    }) => {
      void e2eeRef.current?.handleDeviceRevoked(
        payload.userId,
        payload.deviceId
      );
    };

    socket.on("e2ee:device_revoked", handleDeviceRevoked);
    socket.on("connect", handleConnect);
    socket.on("connect_error", handleConnectError);
    socket.on(SOCKET_EVENTS.MESSAGE_NEW, handleNewMessage);
    socket.on(SOCKET_EVENTS.MESSAGE_UPDATED, handleMessageUpdated);
    socket.on(SOCKET_EVENTS.MESSAGE_DELETED, handleMessageDeleted);
    socket.on(SOCKET_EVENTS.MESSAGE_STATUS, handleMessageStatus);
    socket.on(SOCKET_EVENTS.MESSAGE_REACTION_UPDATED, handleReactionUpdated);
    socket.on(SOCKET_EVENTS.MESSAGE_PIN_UPDATED, handlePinUpdated);
    socket.on(SOCKET_EVENTS.CONVERSATION_READ, handleConversationRead);
    socket.on(SOCKET_EVENTS.CONVERSATION_DELETED, handleConversationDeleted);
    socket.on(
      SOCKET_EVENTS.CONVERSATION_REQUEST_UPDATED,
      handleConversationRequestUpdated
    );
    socket.on(
      SOCKET_EVENTS.CONVERSATION_MUTE_UPDATED,
      handleConversationMuteUpdated
    );
    socket.on(
      SOCKET_EVENTS.CONVERSATION_ARCHIVE_UPDATED,
      handleArchiveUpdated
    );
    socket.on(
      SOCKET_EVENTS.CONVERSATION_DISAPPEARING_UPDATED,
      handleDisappearingUpdated
    );
    socket.on(SOCKET_EVENTS.RELATIONSHIP_UPDATED, handleRelationshipUpdated);
    socket.on(SOCKET_EVENTS.TYPING_START, handleTypingStart);
    socket.on(SOCKET_EVENTS.TYPING_STOP, handleTypingStop);
    socket.on(SOCKET_EVENTS.USER_ONLINE, handleUserOnline);
    socket.on(SOCKET_EVENTS.USER_OFFLINE, handleUserOffline);
    socket.on(SOCKET_EVENTS.GROUP_UPDATED, handleGroupUpdated);
    socket.on(SOCKET_EVENTS.GROUP_MEMBER_ADDED, handleGroupMemberAdded);
    socket.on(SOCKET_EVENTS.GROUP_MEMBER_REMOVED, handleGroupMemberRemoved);
    socket.on(
      SOCKET_EVENTS.GROUP_MEMBER_ROLE_UPDATED,
      handleGroupMemberRoleUpdated
    );

    return () => {
      cancelled = true;
      socket.off("e2ee:device_revoked", handleDeviceRevoked);
      socket.off("connect", handleConnect);
      socket.off("connect_error", handleConnectError);
      socket.off(SOCKET_EVENTS.MESSAGE_NEW, handleNewMessage);
      socket.off(SOCKET_EVENTS.MESSAGE_UPDATED, handleMessageUpdated);
      socket.off(SOCKET_EVENTS.MESSAGE_DELETED, handleMessageDeleted);
      socket.off(SOCKET_EVENTS.MESSAGE_STATUS, handleMessageStatus);
      socket.off(SOCKET_EVENTS.MESSAGE_REACTION_UPDATED, handleReactionUpdated);
      socket.off(SOCKET_EVENTS.MESSAGE_PIN_UPDATED, handlePinUpdated);
      socket.off(SOCKET_EVENTS.CONVERSATION_READ, handleConversationRead);
      socket.off(SOCKET_EVENTS.CONVERSATION_DELETED, handleConversationDeleted);
      socket.off(
        SOCKET_EVENTS.CONVERSATION_REQUEST_UPDATED,
        handleConversationRequestUpdated
      );
      socket.off(
        SOCKET_EVENTS.CONVERSATION_MUTE_UPDATED,
        handleConversationMuteUpdated
      );
      socket.off(
        SOCKET_EVENTS.CONVERSATION_ARCHIVE_UPDATED,
        handleArchiveUpdated
      );
      socket.off(
        SOCKET_EVENTS.CONVERSATION_DISAPPEARING_UPDATED,
        handleDisappearingUpdated
      );
      socket.off(SOCKET_EVENTS.RELATIONSHIP_UPDATED, handleRelationshipUpdated);
      socket.off(SOCKET_EVENTS.TYPING_START, handleTypingStart);
      socket.off(SOCKET_EVENTS.TYPING_STOP, handleTypingStop);
      socket.off(SOCKET_EVENTS.USER_ONLINE, handleUserOnline);
      socket.off(SOCKET_EVENTS.USER_OFFLINE, handleUserOffline);
      socket.off(SOCKET_EVENTS.GROUP_UPDATED, handleGroupUpdated);
      socket.off(SOCKET_EVENTS.GROUP_MEMBER_ADDED, handleGroupMemberAdded);
      socket.off(SOCKET_EVENTS.GROUP_MEMBER_REMOVED, handleGroupMemberRemoved);
      socket.off(
        SOCKET_EVENTS.GROUP_MEMBER_ROLE_UPDATED,
        handleGroupMemberRoleUpdated
      );
      disconnectSocket();
    };
  }, [currentUser, removeConversationFromState]);

  // Filter conversations
  const filteredChats = chats.filter((chat) => {
    const query = searchQuery.toLowerCase().trim();
    if (!query) return true;

    return (
      chat.name.toLowerCase().includes(query) ||
      chat.username.toLowerCase().includes(query)
    );
  });

  // Select conversation and load messages
  const handleSelectChat = useCallback(async (chat: Chat) => {
    setStatusActive(false);
    setSelectedChat({ ...chat, unreadCount: 0 });
    setConversationDetailsOpen(false);
    setReplyingTo(null);
    setErrorBanner(null);

    setChats((prev) =>
      prev.map((item) =>
        item.id === chat.id ? { ...item, unreadCount: 0 } : item
      )
    );

    joinConversationRoom(chat.id);
    setLoadingMessagesFor(chat.id);

    try {
      const [{ items, pagination }, participants, callHistory] = await Promise.all([
        getMessages(chat.id, { limit: 50 }),
        chat.type === "group"
          ? getConversationParticipants(chat.id)
          : Promise.resolve(null),
        getConversationCalls(chat.id, { limit: 50 }).catch(() => null),
      ]);

      for (const item of items) {
        notificationSounds.markSeen(item.id, "incoming");
        countedRequestMsgIdsRef.current.add(item.id);
      }

      const decryptedItems = await Promise.all(
        items.map((item) => decryptMessageIfNeeded(item))
      );
      setMessages((prev) => ({
        ...prev,
        [chat.id]: decryptedItems,
      }));

      setMessagePagination((prev) => ({
        ...prev,
        [chat.id]: {
          page: pagination.page,
          totalPages: pagination.totalPages,
        },
      }));

      if (participants) {
        setParticipantsByConversation((prev) => ({
          ...prev,
          [chat.id]: participants,
        }));
      }

      if (callHistory) {
        setCallsByConversation((prev) => {
          const existing = prev[chat.id] ?? [];
          const serverIds = new Set(callHistory.items.map((c) => c.id));
          const pendingLocal = existing.filter((c) => !serverIds.has(c.id));
          return {
            ...prev,
            [chat.id]: [...pendingLocal, ...callHistory.items],
          };
        });
      }

      if (chat.unreadCount > 0) {
        await markConversationRead(chat.id);
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to load messages"
      );
    } finally {
      setLoadingMessagesFor((curr) => (curr === chat.id ? null : curr));
    }
  }, []);

  const handleLoadOlderMessages = useCallback(async () => {
    if (!selectedChat) return;
    const conversationId = selectedChat.id;
    const current = messagePagination[conversationId];
    if (!current || current.page >= current.totalPages) return;
    if (loadingOlderFor === conversationId) return;

    setLoadingOlderFor(conversationId);
    try {
      const { items, pagination } = await getMessages(conversationId, {
        page: current.page + 1,
        limit: 50,
      });

      setMessages((prev) => {
        const existing = prev[conversationId] ?? [];
        const existingIds = new Set(existing.map((message) => message.id));
        const older = items.filter((message) => !existingIds.has(message.id));
        return {
          ...prev,
          [conversationId]: [...older, ...existing],
        };
      });

      setMessagePagination((prev) => ({
        ...prev,
        [conversationId]: {
          page: pagination.page,
          totalPages: pagination.totalPages,
        },
      }));
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to load older messages"
      );
    } finally {
      setLoadingOlderFor((curr) => (curr === conversationId ? null : curr));
    }
  }, [selectedChat, messagePagination, loadingOlderFor]);

  // Start or open conversation from user search/contacts modal
  const handleSelectUser = async (user: PublicUser) => {
    const { conversation } = await createConversation({
      participantId: user.id,
    });

    setChats((prev) => {
      const exists = prev.some((c) => c.id === conversation.id);
      return exists ? prev : [conversation, ...prev];
    });

    await handleSelectChat(conversation);
  };

  const handledDeepLinkRef = useRef(false);
  useEffect(() => {
    if (
      handledDeepLinkRef.current ||
      authStatus !== "authenticated" ||
      typeof window === "undefined"
    ) {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const deepLinkStatusId = params.get("statusId")?.trim();
    if (deepLinkStatusId) {
      handledDeepLinkRef.current = true;
      setSelectedChat(null);
      setStatusActive(true);
      setTargetStatusId(deepLinkStatusId);
      return;
    }

    const targetUsername = params.get("chat")?.replace(/^@+/, "").trim();
    if (!targetUsername) return;
    handledDeepLinkRef.current = true;
    void getUserByUsername(targetUsername)
      .then((user) => {
        if (currentUser?.id && user.id === currentUser.id) return;
        return handleSelectUser(user);
      })
      .catch(() => {})
      .finally(() => {
        window.history.replaceState(null, "", "/");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authStatus]);

  const handleGroupCreated = async (group: Chat) => {
    setChats((prev) => {
      const exists = prev.some((c) => c.id === group.id);
      return exists ? prev : [group, ...prev];
    });
    await handleSelectChat(group);
  };

  // Send message (Socket.IO with REST fallback, deduplicated by message id)
  const handleSendMessage = (content: string) => {
    if (!selectedChat || !currentUser || !content.trim()) return;

    const trimmed = content.trim();
    if (selectedChat.type === "private") {
      if (
        selectedChat.relationshipStatus === "blocked" ||
        selectedChat.requestStatus === "rejected"
      ) {
        setErrorBanner("This message request was declined.");
        return;
      }
      if (isIncomingMessageRequest(selectedChat, currentUser.id)) {
        setErrorBanner("Accept the message request before replying.");
        return;
      }
      if (isOutgoingMessageRequest(selectedChat, currentUser.id)) {
        const quota = getOutgoingRequestQuota(selectedChat);
        const charLen = countMessageChars(trimmed);
        if (quota.messagesRemaining <= 0) {
          setErrorBanner(
            `Message request limit reached: maximum ${MESSAGE_REQUEST_MAX_MESSAGES} messages allowed before acceptance.`
          );
          return;
        }
        if (charLen > quota.charsRemaining) {
          setErrorBanner(
            `Message request limit reached: combined messages cannot exceed ${MESSAGE_REQUEST_MAX_CHARS} characters before acceptance.`
          );
          return;
        }
      }
    }

    notificationSounds.unlock();
    const conversationId = selectedChat.id;
    const replyToId = replyingTo?.id ?? undefined;
    setReplyingTo(null);
    const tempId = `temp-${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    const optimisticMessage: Message = {
      id: tempId,
      clientKey: tempId,
      conversationId,
      senderId: currentUser.id,
      replyToId: replyToId ?? null,
      content: trimmed,
      messageType: "text",
      isEncrypted: true,
      status: "sending",
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    setMessages((prev) => ({
      ...prev,
      [conversationId]: [...(prev[conversationId] ?? []), optimisticMessage],
    }));

    setChats((prev) =>
      prev.map((chat) =>
        chat.id === conversationId
          ? { ...chat, lastMessage: trimmed, lastMessageAt: now, unreadCount: 0 }
          : chat
      )
    );

    const reconcileSentMessage = (saved: Message) => {
      notificationSounds.playOutgoing(saved.id);
      const shouldCountForRequest = !countedRequestMsgIdsRef.current.has(
        saved.id
      );
      if (shouldCountForRequest) {
        countedRequestMsgIdsRef.current.add(saved.id);
      }
      const savedChars =
        saved.messageType === "voice" ? 0 : countMessageChars(saved.content);

      setMessages((prev) => {
        const current = prev[conversationId] ?? [];
        const tempMsg = current.find((m) => m.id === tempId);
        const existingSaved = current.find((m) => m.id === saved.id);
        const stableClientKey =
          existingSaved?.clientKey ?? tempMsg?.clientKey ?? tempId;
        const withoutTemp = current.filter((m) => m.id !== tempId);
        return {
          ...prev,
          [conversationId]: upsertMessageList(withoutTemp, {
            ...saved,
            clientKey: stableClientKey,
          }),
        };
      });

      if (shouldCountForRequest) {
        setChats((prev) =>
          prev.map((chat) => {
            if (
              chat.id !== conversationId ||
              chat.type !== "private" ||
              chat.requestStatus !== "pending"
            ) {
              return chat;
            }
            return {
              ...chat,
              requestMessageCount: (chat.requestMessageCount ?? 0) + 1,
              requestCharCount: (chat.requestCharCount ?? 0) + savedChars,
            };
          })
        );
        setSelectedChat((prev) => {
          if (
            !prev ||
            prev.id !== conversationId ||
            prev.type !== "private" ||
            prev.requestStatus !== "pending"
          ) {
            return prev;
          }
          return {
            ...prev,
            requestMessageCount: (prev.requestMessageCount ?? 0) + 1,
            requestCharCount: (prev.requestCharCount ?? 0) + savedChars,
          };
        });
      }
    };

    const removeTempOnError = (message: string) => {
      setMessages((prev) => ({
        ...prev,
        [conversationId]: (prev[conversationId] ?? []).filter(
          (m) => m.id !== tempId
        ),
      }));
      setErrorBanner(message);
    };

    const sendEncryptedPayload = async () => {
      const manager = e2eeRef.current;
      if (!manager) {
        throw new Error("End-to-end encryption is not initialized yet.");
      }

      const payloadObj = {
        kind: "text" as const,
        text: trimmed,
        replyToId: replyToId ?? null,
        sentAt: now,
      };

      let senderDeviceId: number;
      let envelopes: import("@/types/chat").EncryptedEnvelope[];

      if (selectedChat.type === "private") {
        const peerId = selectedChat.participant?.id;
        if (!peerId) {
          throw new Error("Missing recipient for encrypted conversation.");
        }
        const enc = await manager.encryptPairwisePayload([peerId], payloadObj);
        senderDeviceId = enc.senderDeviceId;
        envelopes = enc.envelopes;
      } else {
        let participants = participantsByConversation[conversationId];
        if (!participants || participants.length === 0) {
          participants = await getConversationParticipants(conversationId);
          setParticipantsByConversation((prev) => ({
            ...prev,
            [conversationId]: participants,
          }));
        }
        const memberIds = participants
          .map((p) => p.id)
          .filter((id) => id !== currentUser.id);
        const enc = await manager.encryptGroupPayload(
          conversationId,
          memberIds,
          payloadObj
        );
        senderDeviceId = enc.senderDeviceId;
        envelopes = enc.envelopes;
        if (enc.distributionEnvelopes && enc.distributionEnvelopes.length > 0) {
          await sendMessage(conversationId, {
            content: "[Encrypted group key]",
            messageType: "text",
            isEncrypted: true,
            encryptionVersion: 1,
            senderDeviceId,
            encryptedEnvelopes: enc.distributionEnvelopes,
          });
        }
      }

      const saved = await sendMessage(conversationId, {
        content: "[Encrypted message]",
        messageType: "text",
        replyToId,
        isEncrypted: true,
        encryptionVersion: 1,
        senderDeviceId,
        encryptedEnvelopes: envelopes,
      });
      reconcileSentMessage({ ...saved, content: trimmed });
    };

    void sendEncryptedPayload().catch((err) => {
      removeTempOnError(
        err instanceof Error ? err.message : "Failed to encrypt & send message"
      );
    });
  };

  const handleSendVoiceMessage = async (voice: VoiceDraftPayload) => {
    if (!selectedChat || !currentUser) return;

    if (selectedChat.type === "private") {
      if (
        selectedChat.relationshipStatus === "blocked" ||
        selectedChat.requestStatus === "rejected"
      ) {
        setErrorBanner("This message request was declined.");
        return;
      }
      if (isIncomingMessageRequest(selectedChat, currentUser.id)) {
        setErrorBanner("Accept the message request before replying.");
        return;
      }
      if (isOutgoingMessageRequest(selectedChat, currentUser.id)) {
        const quota = getOutgoingRequestQuota(selectedChat);
        if (quota.messagesRemaining <= 0) {
          setErrorBanner(
            `Message request limit reached: maximum ${MESSAGE_REQUEST_MAX_MESSAGES} messages allowed before acceptance.`
          );
          return;
        }
      }
    }

    notificationSounds.unlock();
    const conversationId = selectedChat.id;
    const replyToId = replyingTo?.id ?? undefined;
    setReplyingTo(null);
    const tempId = `temp-voice-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const localUrl = URL.createObjectURL(voice.blob);

    const optimisticMessage: Message = {
      id: tempId,
      clientKey: tempId,
      conversationId,
      senderId: currentUser.id,
      replyToId: replyToId ?? null,
      content: "Voice message",
      messageType: "voice",
      localAudioUrl: localUrl,
      voice: {
        id: tempId,
        mimeType: voice.mimeType,
        durationMs: voice.durationMs,
        byteSize: voice.blob.size,
        waveform: voice.waveform,
        url: "",
      },
      status: "sending",
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    setMessages((prev) => ({
      ...prev,
      [conversationId]: [...(prev[conversationId] ?? []), optimisticMessage],
    }));

    setChats((prev) =>
      prev.map((chat) =>
        chat.id === conversationId
          ? {
              ...chat,
              lastMessage: "Voice message",
              lastMessageAt: now,
              unreadCount: 0,
            }
          : chat
      )
    );

    try {
      const saved = await sendVoiceMessage(conversationId, {
        blob: voice.blob,
        mimeType: voice.mimeType,
        durationMs: voice.durationMs,
        waveform: voice.waveform,
        replyToId,
      });

      notificationSounds.playOutgoing(saved.id);
      const shouldCountForRequest = !countedRequestMsgIdsRef.current.has(
        saved.id
      );
      if (shouldCountForRequest) {
        countedRequestMsgIdsRef.current.add(saved.id);
      }

      setMessages((prev) => {
        const current = prev[conversationId] ?? [];
        const tempMsg = current.find((m) => m.id === tempId);
        const existingSaved = current.find((m) => m.id === saved.id);
        const stableClientKey =
          existingSaved?.clientKey ?? tempMsg?.clientKey ?? tempId;
        const withoutTemp = current.filter((m) => m.id !== tempId);
        return {
          ...prev,
          [conversationId]: upsertMessageList(withoutTemp, {
            ...saved,
            clientKey: stableClientKey,
          }),
        };
      });

      if (shouldCountForRequest) {
        setChats((prev) =>
          prev.map((chat) => {
            if (
              chat.id !== conversationId ||
              chat.type !== "private" ||
              chat.requestStatus !== "pending"
            ) {
              return chat;
            }
            return {
              ...chat,
              requestMessageCount: (chat.requestMessageCount ?? 0) + 1,
            };
          })
        );
        setSelectedChat((prev) => {
          if (
            !prev ||
            prev.id !== conversationId ||
            prev.type !== "private" ||
            prev.requestStatus !== "pending"
          ) {
            return prev;
          }
          return {
            ...prev,
            requestMessageCount: (prev.requestMessageCount ?? 0) + 1,
          };
        });
      }
    } catch (err) {
      setMessages((prev) => ({
        ...prev,
        [conversationId]: (prev[conversationId] ?? []).filter(
          (m) => m.id !== tempId
        ),
      }));
      const msg =
        err instanceof Error ? err.message : "Failed to send voice message";
      setErrorBanner(msg);
      throw err;
    } finally {
      URL.revokeObjectURL(localUrl);
    }
  };

  const handleEditMessage = async (messageId: string, content: string) => {
    const manager = e2eeRef.current;
    const convId = selectedChat?.id;
    let updated: Message;

    if (manager && convId && selectedChat) {
      const payloadObj = {
        kind: "text" as const,
        text: content,
        sentAt: new Date().toISOString(),
      };
      if (selectedChat.type === "private" && selectedChat.participant?.id) {
        const enc = await manager.encryptPairwisePayload(
          [selectedChat.participant.id],
          payloadObj
        );
        updated = await editMessage(messageId, "[Encrypted message]", {
          isEncrypted: true,
          encryptionVersion: 1,
          senderDeviceId: enc.senderDeviceId,
          encryptedEnvelopes: enc.envelopes,
        });
      } else {
        const memberIds = (participantsByConversation[convId] ?? [])
          .map((p) => p.id)
          .filter((id) => id !== currentUser?.id);
        const enc = await manager.encryptGroupPayload(
          convId,
          memberIds,
          payloadObj
        );
        updated = await editMessage(messageId, "[Encrypted message]", {
          isEncrypted: true,
          encryptionVersion: 1,
          senderDeviceId: enc.senderDeviceId,
          encryptedEnvelopes: enc.envelopes,
        });
      }
      updated = { ...updated, content };
    } else {
      updated = await editMessage(messageId, content);
    }
    setMessages((prev) => {
      const list = prev[updated.conversationId] ?? [];
      return {
        ...prev,
        [updated.conversationId]: list.map((m) =>
          m.id === updated.id ? updated : m
        ),
      };
    });
    if (selectedChat?.id === updated.conversationId && selectedChat.requestStatus === "pending") {
      void getConversation(updated.conversationId)
        .then((refreshed) => {
          setChats((prev) =>
            prev.map((c) => (c.id === refreshed.id ? refreshed : c))
          );
          setSelectedChat((prev) =>
            prev && prev.id === refreshed.id ? refreshed : prev
          );
        })
        .catch(() => {});
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    const deleted = await deleteMessage(messageId);
    setMessages((prev) => {
      const list = prev[deleted.conversationId] ?? [];
      return {
        ...prev,
        [deleted.conversationId]: list.map((m) =>
          m.id === deleted.id ? deleted : m
        ),
      };
    });
  };

  const handleTogglePin = async (conversationId: string, pinned: boolean) => {
    await pinConversation(conversationId, pinned);
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === conversationId ? { ...chat, pinned } : chat
      )
    );
    setSelectedChat((prev) =>
      prev && prev.id === conversationId ? { ...prev, pinned } : prev
    );
  };

  const handleToggleMute = async (conversationId: string, muted: boolean) => {
    await muteConversation(conversationId, muted);
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === conversationId ? { ...chat, muted } : chat
      )
    );
    setSelectedChat((prev) =>
      prev && prev.id === conversationId ? { ...prev, muted } : prev
    );
  };

  const handleToggleArchive = async (
    conversationId: string,
    archived: boolean
  ) => {
    await archiveConversation(conversationId, archived);
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === conversationId ? { ...chat, archived } : chat
      )
    );
    setSelectedChat((prev) =>
      prev && prev.id === conversationId ? { ...prev, archived } : prev
    );
  };

  const handleSetDisappearing = async (
    conversationId: string,
    ttlSeconds: number | null
  ) => {
    const res = await setDisappearingMessages(conversationId, ttlSeconds);
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === conversationId
          ? { ...chat, disappearingTtlSeconds: res.disappearingTtlSeconds }
          : chat
      )
    );
    setSelectedChat((prev) =>
      prev && prev.id === conversationId
        ? { ...prev, disappearingTtlSeconds: res.disappearingTtlSeconds }
        : prev
    );
  };

  const handleDraftChange = useCallback(
    (conversationId: string, value: string) => {
      setDraftsByConversation((prev) => {
        const next = { ...prev };
        if (value) {
          next[conversationId] = value;
        } else {
          delete next[conversationId];
        }
        try {
          window.localStorage.setItem("callink:drafts", JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
    },
    []
  );

  const handleChangeWallpaper = useCallback((id: string) => {
    setWallpaperId(id);
    try {
      window.localStorage.setItem("callink:wallpaper", id);
    } catch {
      // ignore
    }
  }, []);

  const handleSendAttachment = async (
    draft: AttachmentDraftPayload,
    onProgress?: (percent: number) => void
  ) => {
    if (!selectedChat || !currentUser) return;
    const convId = selectedChat.id;
    const replyToId = replyingTo?.id;
    setReplyingTo(null);

    const manager = e2eeRef.current;
    if (!manager) {
      throw new Error("End-to-end encryption is not initialized yet.");
    }

    // Encrypt file locally with AES-256-GCM before uploading
    const encryptedMedia = await encryptMediaBlob(draft.file);
    // Videos go direct-to-Cloudinary (signed raw upload of the ciphertext)
    // so the bytes never pass through the API server's body-size limits.
    // Images keep the existing server-proxied upload unchanged.
    const isVideoDraft = draft.mimeType.startsWith("video/");
    const uploadedFile = isVideoDraft
      ? await uploadAttachmentFileDirect(
          convId,
          {
            file: encryptedMedia.encryptedBlob,
            fileName: draft.fileName,
            mimeType: "application/octet-stream",
          },
          onProgress
        )
      : await uploadAttachmentFile(
          convId,
          {
            file: encryptedMedia.encryptedBlob,
            fileName: draft.fileName,
            mimeType: "application/octet-stream",
          },
          onProgress
        );

    const mediaDescriptor = {
      keyBase64: encryptedMedia.keyBase64,
      ivBase64: encryptedMedia.ivBase64,
      sha256Base64: encryptedMedia.sha256Base64,
      fileName: draft.fileName,
      mimeType: draft.mimeType,
      byteSize: draft.file.size,
    };

    const caption = draft.caption?.trim() || "";
    const mediaPayload = {
      kind: "media" as const,
      caption: caption || undefined,
      media: mediaDescriptor,
      sentAt: new Date().toISOString(),
    };

    const messageType = draft.mimeType.startsWith("image/") ? "image" : "file";
    let sentMessage: Message;

    if (selectedChat.type === "private" && selectedChat.participant?.id) {
      const enc = await manager.encryptPairwisePayload(
        [selectedChat.participant.id],
        mediaPayload
      );
      sentMessage = await sendMessage(convId, {
        content: "[Encrypted attachment]",
        messageType,
        replyToId,
        isEncrypted: true,
        encryptionVersion: 1,
        senderDeviceId: enc.senderDeviceId,
        encryptedEnvelopes: enc.envelopes,
        attachmentToken: uploadedFile.attachmentToken,
      });
    } else {
      const memberIds = (participantsByConversation[convId] ?? [])
        .map((p) => p.id)
        .filter((id) => id !== currentUser.id);
      const enc = await manager.encryptGroupPayload(
        convId,
        memberIds,
        mediaPayload
      );
      if (enc.distributionEnvelopes && enc.distributionEnvelopes.length > 0) {
        await sendMessage(convId, {
          content: "[Encrypted group key]",
          messageType: "text",
          isEncrypted: true,
          encryptionVersion: 1,
          senderDeviceId: enc.senderDeviceId,
          encryptedEnvelopes: enc.distributionEnvelopes,
        });
      }
      sentMessage = await sendMessage(convId, {
        content: "[Encrypted attachment]",
        messageType,
        replyToId,
        isEncrypted: true,
        encryptionVersion: 1,
        senderDeviceId: enc.senderDeviceId,
        encryptedEnvelopes: enc.envelopes,
        attachmentToken: uploadedFile.attachmentToken,
      });
    }

    onProgress?.(100);

    const hydrated: Message = {
      ...sentMessage,
      content: caption,
      isEncrypted: true,
      encryptedMedia: mediaDescriptor,
    };

    setMessages((prev) => ({
      ...prev,
      [convId]: upsertMessageList(prev[convId] ?? [], hydrated),
    }));
    setChats((prev) =>
      prev.map((c) =>
        c.id === convId
          ? {
              ...c,
              lastMessage: caption ? `🔒 ${caption}` : `🔒 ${draft.fileName}`,
              lastMessageAt: hydrated.createdAt,
            }
          : c
      )
    );
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    const res = await toggleMessageReaction(messageId, emoji);
    setMessages((prev) => ({
      ...prev,
      [res.conversationId]: (prev[res.conversationId] ?? []).map((m) =>
        m.id === res.messageId ? { ...m, reactions: res.reactions } : m
      ),
    }));
  };

  const handleTogglePinMessage = async (messageId: string, pinned: boolean) => {
    const res = await pinMessage(messageId, pinned);
    setMessages((prev) => ({
      ...prev,
      [res.conversationId]: (prev[res.conversationId] ?? []).map((m) =>
        m.id === res.messageId
          ? {
              ...m,
              isPinned: res.isPinned,
              pinnedBy: res.pinnedBy,
              pinnedAt: res.pinnedAt,
            }
          : m
      ),
    }));
  };

  const handleToggleStarMessage = async (
    messageId: string,
    starred: boolean
  ) => {
    if (starred) {
      await starMessage(messageId);
    } else {
      await unstarMessage(messageId);
    }
    setMessages((prev) => {
      const next: Record<string, Message[]> = {};
      for (const [cid, list] of Object.entries(prev)) {
        next[cid] = list.map((m) =>
          m.id === messageId ? { ...m, isStarred: starred } : m
        );
      }
      return next;
    });
  };

  const handleForwardMessage = async (
    messageId: string,
    conversationIds: string[]
  ) => {
    const createdList = await forwardMessage(messageId, conversationIds);
    for (const created of createdList) {
      setMessages((prev) => ({
        ...prev,
        [created.conversationId]: upsertMessageList(
          prev[created.conversationId] ?? [],
          created
        ),
      }));
    }
  };

  const handleShareStatus = async (
    status: StatusItem,
    conversationIds: string[]
  ) => {
    if (!currentUser) return;
    const manager = e2eeRef.current;
    if (!manager) {
      throw new Error("End-to-end encryption is not initialized yet.");
    }

    const verified = await shareStatus(status.id, conversationIds);
    const shared = verified.status;
    const statusText = shared.textContent?.trim() || "";
    const sharedStatusMeta = {
      statusId: shared.id,
      authorId: shared.author.id,
      authorName: shared.author.name,
      authorUsername: shared.author.username,
    };
    const previewLabel = statusText || `Shared status from ${shared.author.name}`;

    let imageFile: File | null = null;
    if (shared.type === "image" && shared.imageUrl) {
      try {
        const resolvedUrl = resolveStatusImageUrl(shared.imageUrl);
        const res = await fetch(resolvedUrl, { credentials: "include" });
        if (res.ok) {
          const blob = await res.blob();
          const mimeType =
            shared.imageMimeType || blob.type || "image/jpeg";
          const ext = mimeType.split("/")[1]?.split(";")[0] || "jpg";
          imageFile = new File([blob], `status-${shared.id}.${ext}`, {
            type: mimeType,
          });
        }
      } catch {
        imageFile = null;
      }
    }

    for (const targetConvId of verified.conversationIds) {
      const targetChat = chats.find((c) => c.id === targetConvId);
      if (!targetChat) continue;

      const sentAt = new Date().toISOString();
      let encryptedMediaResult: Awaited<
        ReturnType<typeof encryptMediaBlob>
      > | null = null;
      let uploadedFile: Awaited<ReturnType<typeof uploadAttachmentFile>> | null =
        null;

      if (imageFile) {
        encryptedMediaResult = await encryptMediaBlob(imageFile);
        uploadedFile = await uploadAttachmentFile(targetConvId, {
          file: encryptedMediaResult.encryptedBlob,
          fileName: imageFile.name,
          mimeType: "application/octet-stream",
        });
      }

      const payloadObj =
        imageFile && encryptedMediaResult
          ? {
              kind: "media" as const,
              caption: statusText || undefined,
              media: {
                keyBase64: encryptedMediaResult.keyBase64,
                ivBase64: encryptedMediaResult.ivBase64,
                sha256Base64: encryptedMediaResult.sha256Base64,
                fileName: imageFile.name,
                mimeType: imageFile.type || "image/jpeg",
                byteSize: imageFile.size,
              },
              sharedStatus: sharedStatusMeta,
              sentAt,
            }
          : {
              kind: "text" as const,
              text: statusText,
              replyToId: null,
              sharedStatus: sharedStatusMeta,
              sentAt,
            };

      let senderDeviceId: number;
      let envelopes: import("@/types/chat").EncryptedEnvelope[];

      if (targetChat.type === "private") {
        const peerId = targetChat.participant?.id;
        if (!peerId) {
          throw new Error("Missing recipient for encrypted conversation.");
        }
        const enc = await manager.encryptPairwisePayload([peerId], payloadObj);
        senderDeviceId = enc.senderDeviceId;
        envelopes = enc.envelopes;
      } else {
        let participants = participantsByConversation[targetConvId];
        if (!participants || participants.length === 0) {
          participants = await getConversationParticipants(targetConvId);
          setParticipantsByConversation((prev) => ({
            ...prev,
            [targetConvId]: participants,
          }));
        }
        const memberIds = participants
          .map((p) => p.id)
          .filter((id) => id !== currentUser.id);
        const enc = await manager.encryptGroupPayload(
          targetConvId,
          memberIds,
          payloadObj
        );
        senderDeviceId = enc.senderDeviceId;
        envelopes = enc.envelopes;
        if (enc.distributionEnvelopes && enc.distributionEnvelopes.length > 0) {
          await sendMessage(targetConvId, {
            content: "[Encrypted group key]",
            messageType: "text",
            isEncrypted: true,
            encryptionVersion: 1,
            senderDeviceId,
            encryptedEnvelopes: enc.distributionEnvelopes,
          });
        }
      }

      const saved = await sendMessage(targetConvId, {
        content:
          imageFile && uploadedFile
            ? "[Encrypted attachment]"
            : "[Encrypted message]",
        messageType: imageFile && uploadedFile ? "image" : "text",
        isEncrypted: true,
        encryptionVersion: 1,
        senderDeviceId,
        encryptedEnvelopes: envelopes,
        ...(uploadedFile ? { attachmentToken: uploadedFile.attachmentToken } : {}),
      });

      const hydrated: Message =
        payloadObj.kind === "media"
          ? {
              ...saved,
              content: statusText,
              isEncrypted: true,
              encryptedMedia: payloadObj.media,
              sharedStatus: sharedStatusMeta,
            }
          : {
              ...saved,
              content: statusText,
              sharedStatus: sharedStatusMeta,
            };

      setMessages((prev) => ({
        ...prev,
        [targetConvId]: upsertMessageList(prev[targetConvId] ?? [], hydrated),
      }));

      setChats((prev) =>
        prev.map((chat) =>
          chat.id === targetConvId
            ? {
                ...chat,
                lastMessage: previewLabel,
                lastMessageAt: hydrated.createdAt,
              }
            : chat
        )
      );
    }
  };

  const handleOpenSharedStatus = useCallback((statusId: string) => {
    setSelectedChat(null);
    setConversationDetailsOpen(false);
    setReplyingTo(null);
    setStatusActive(true);
    setTargetStatusId(statusId);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("statusId", statusId);
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  }, []);

  const handleReportUser = async (
    userId: string,
    reason: string,
    details: string
  ) => {
    await reportUser(userId, {
      reason,
      details,
      conversationId: selectedChat?.id,
    });
  };

  const handleUpdateSettings = async (
    partial: Partial<UserPrivacySettings>
  ) => {
    const updated = await updateMySettings(partial);
    if (currentUser) {
      setCurrentUser({ ...currentUser, settings: updated });
    }
  };

  const handleAcceptRequest = async (conversationId: string) => {
    try {
      const updated = await acceptMessageRequest(conversationId);
      setChats((prev) =>
        prev.map((chat) => (chat.id === updated.id ? updated : chat))
      );
      setSelectedChat((prev) =>
        prev && prev.id === updated.id ? updated : prev
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to accept message request"
      );
    }
  };

  const handleRejectRequest = async (conversationId: string) => {
    try {
      await rejectMessageRequest(conversationId);
      removeConversationFromState(conversationId);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to reject message request"
      );
    }
  };

  const handleBlockUser = async (targetUserId: string) => {
    try {
      const result = await blockUser(targetUserId);
      const patchChat = (chat: Chat): Chat =>
        result.conversationIds.includes(chat.id) ||
        (chat.type === "private" && chat.participant?.id === targetUserId)
          ? {
              ...chat,
              relationshipStatus: result.relationshipStatus,
              requestStatus: result.requestStatus,
              blockedBy: result.blockedBy,
              online: false,
              participant: chat.participant
                ? { ...chat.participant, online: false, lastSeen: null }
                : null,
            }
          : chat;

      setChats((prev) => prev.map(patchChat));
      setSelectedChat((prev) => (prev ? patchChat(prev) : prev));
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to block user"
      );
      throw err;
    }
  };

  const handleUnblockUser = async (targetUserId: string) => {
    try {
      const result = await unblockUser(targetUserId);
      const patchChat = (chat: Chat): Chat =>
        result.conversationIds.includes(chat.id) ||
        (chat.type === "private" && chat.participant?.id === targetUserId)
          ? {
              ...chat,
              relationshipStatus: result.relationshipStatus,
              requestStatus: result.requestStatus,
              blockedBy: null,
            }
          : chat;

      setChats((prev) => prev.map(patchChat));
      setSelectedChat((prev) => (prev ? patchChat(prev) : prev));

      for (const convId of result.conversationIds) {
        void getConversation(convId)
          .then((refreshed) => {
            setChats((prev) =>
              prev.map((c) => (c.id === refreshed.id ? refreshed : c))
            );
            setSelectedChat((prev) =>
              prev && prev.id === refreshed.id ? refreshed : prev
            );
          })
          .catch(() => {});
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to unblock user"
      );
      throw err;
    }
  };

  const handleMarkRead = async (conversationId: string) => {
    await markConversationRead(conversationId);
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === conversationId ? { ...chat, unreadCount: 0 } : chat
      )
    );
    setSelectedChat((prev) =>
      prev && prev.id === conversationId ? { ...prev, unreadCount: 0 } : prev
    );
  };

  const handleLeaveGroup = async (conversationId: string) => {
    await leaveGroup(conversationId);
    setChats((prev) => prev.filter((chat) => chat.id !== conversationId));
    setSelectedChat((prev) =>
      prev && prev.id === conversationId ? null : prev
    );
  };

  const handleDeleteConversation = async (conversationId: string) => {
    await deleteConversation(conversationId);
    removeConversationFromState(conversationId);
  };

  const handleDeleteGroup = async (conversationId: string) => {
    await deleteGroup(conversationId);
    setChats((prev) => prev.filter((chat) => chat.id !== conversationId));
    setSelectedChat((prev) =>
      prev && prev.id === conversationId ? null : prev
    );
  };

  const handleTypingChange = (isTyping: boolean) => {
    if (!selectedChat) return;
    if (isTyping) {
      emitTypingStart(selectedChat.id);
    } else {
      emitTypingStop(selectedChat.id);
    }
  };

  const handleUpdateProfile = async (input: {
    name?: string;
    username?: string;
    bio?: string;
  }) => {
    const updated = await updateMyProfile(input);
    setCurrentUser(updated);
  };

  const handleStartCall = (callType: CallType) => {
    if (!selectedChat) return;
    if (selectedChat.type === "group") {
      void groupCall.startGroupCall(selectedChat.id, callType);
      return;
    }
    const callDisabledReason = getCallDisabledReasonForChat(selectedChat);
    if (callDisabledReason) {
      setErrorBanner(callDisabledReason);
      return;
    }
    if (!selectedChat.participant) {
      return;
    }
    void webRtcCall.startCall(selectedChat.id, callType, {
      id: selectedChat.participant.id,
      name: selectedChat.participant.name,
      username: selectedChat.participant.username,
      avatarUrl: selectedChat.participant.avatarUrl,
    });
  };

  const handleLogout = async () => {
    await authLogout();
    disconnectSocket();
    router.replace("/login");
  };

  if (authStatus === "loading" || !currentUser) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 bg-background px-4">
        <div className="relative">
          <span className="absolute inset-0 -z-10 rounded-[1.75rem] bg-primary/30 blur-2xl" />
          <CallinkMark className="size-16 animate-pulse rounded-[1.5rem]" />
        </div>
        <div className="text-center">
          <p className="text-sm font-semibold">Loading Callink</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {authError || "Preparing your conversations..."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background">
      {activeErrorBanner && (
        <div className="flex items-center justify-between gap-2 border-b border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive sm:px-4">
          <span className="flex min-w-0 flex-1 items-center gap-2 break-words">
            <AlertCircle className="size-3.5 shrink-0" />
            {activeErrorBanner}
          </span>
          <button
            type="button"
            onClick={() => {
              setErrorBanner(null);
              webRtcCall.clearCallError();
              groupCall.clearCallError();
            }}
            className="flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-1 font-medium hover:bg-destructive/10"
            aria-label="Dismiss error"
          >
            <X className="size-3.5" />
            Dismiss
          </button>
        </div>
      )}

      <div
        className={`${
          statusActive && !selectedChat ? "bg-background" : "chat-wallpaper"
        } flex min-h-0 flex-1 overflow-hidden`}
      >
        {/* Floating Left Sidebar: full-width on mobile when no chat/status selected, hidden on mobile when chat or status is open */}
        <div
          className={`${
            selectedChat || statusActive ? "hidden md:flex" : "flex w-full md:w-auto"
          } min-h-0 shrink-0 p-2.5 sm:p-3`}
        >
          <ChatRightPannel
            currentUser={currentUser}
            onNewChat={() => setOpen(true)}
            onNewGroup={() => setCreateGroupOpen(true)}
            onSelectChat={(chat) => void handleSelectChat(chat)}
            selectedChatId={selectedChat?.id ?? null}
            chats={filteredChats}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onUpdateProfile={handleUpdateProfile}
            onLogout={handleLogout}
            isLoadingChats={isLoadingChats}
            onTogglePin={handleTogglePin}
            onToggleMute={handleToggleMute}
            onToggleArchive={handleToggleArchive}
            onMarkRead={handleMarkRead}
            onLeaveGroup={handleLeaveGroup}
            onDeleteGroup={handleDeleteGroup}
            onDeleteConversation={handleDeleteConversation}
            onOpenStarredMessages={() => setStarredModalOpen(true)}
            onOpenSettings={() => setSettingsModalOpen(true)}
            onOpenSecurity={() => setSecurityModalOpen(true)}
            onOpenStatus={() => {
              setSelectedChat(null);
              setConversationDetailsOpen(false);
              setReplyingTo(null);
              setStatusActive(true);
            }}
            isStatusActive={statusActive && !selectedChat}
            draftsByConversation={draftsByConversation}
            onError={setErrorBanner}
          />
        </div>

        {/* Center Content Area: Conversation View or Status Timeline */}
        <div
          className={`${
            selectedChat || statusActive ? "flex" : "hidden md:flex"
          } min-h-0 min-w-0 flex-1`}
        >
          {selectedChat ? (
            <ChatConversationView
              chat={selectedChat}
              currentUserId={currentUser.id}
              messages={messages[selectedChat.id] ?? []}
              participants={participantsByConversation[selectedChat.id] ?? []}
              isLoadingMessages={loadingMessagesFor === selectedChat.id}
              isTyping={
                Object.keys(typingByConversation[selectedChat.id] ?? {})
                  .length > 0
              }
              typingUserNames={Object.values(
                typingByConversation[selectedChat.id] ?? {}
              )}
              replyingTo={replyingTo}
              onReplyMessage={setReplyingTo}
              onCancelReply={() => setReplyingTo(null)}
              onSendMessage={handleSendMessage}
              onSendVoiceMessage={handleSendVoiceMessage}
              onSendAttachment={handleSendAttachment}
              onEditMessage={handleEditMessage}
              onDeleteMessage={handleDeleteMessage}
              onToggleReaction={handleToggleReaction}
              onTogglePinMessage={handleTogglePinMessage}
              onToggleStarMessage={handleToggleStarMessage}
              onForwardMessage={setForwardingMessage}
              onOpenSharedStatus={handleOpenSharedStatus}
              onTogglePin={handleTogglePin}
              onToggleMute={handleToggleMute}
              onToggleArchive={handleToggleArchive}
              onSetDisappearing={handleSetDisappearing}
              onAcceptRequest={handleAcceptRequest}
              onRejectRequest={handleRejectRequest}
              onBlockUser={handleBlockUser}
              onUnblockUser={handleUnblockUser}
              onReportUser={handleReportUser}
              onTypingChange={handleTypingChange}
              draftValue={draftsByConversation[selectedChat.id] ?? ""}
              onDraftChange={(val) => handleDraftChange(selectedChat.id, val)}
              wallpaperId={wallpaperId}
              onOpenConversationDetails={() => setConversationDetailsOpen(true)}
              onOpenSecurity={() => setSecurityModalOpen(true)}
              onStartCall={handleStartCall}
              onJoinGroupCall={(callId) => void groupCall.joinGroupCall({ callId })}
              activeGroupCall={
                selectedChat.type === "group"
                  ? (groupCall.activeCallsByConversation[selectedChat.id] ?? null)
                  : null
              }
              isCallActive={
                webRtcCall.callState !== "idle" ||
                groupCall.groupCallState !== "idle"
              }
              calls={callsByConversation[selectedChat.id] ?? []}
              hasOlderMessages={
                (messagePagination[selectedChat.id]?.page ?? 1) <
                (messagePagination[selectedChat.id]?.totalPages ?? 1)
              }
              isLoadingOlder={loadingOlderFor === selectedChat.id}
              onLoadOlder={() => void handleLoadOlderMessages()}
              onBack={() => {
                setSelectedChat(null);
                setConversationDetailsOpen(false);
                setReplyingTo(null);
              }}
            />
          ) : statusActive ? (
            <StatusFeed
              currentUser={currentUser}
              chats={chats}
              targetStatusId={targetStatusId}
              onClearTargetStatus={() => {
                setTargetStatusId(null);
                if (typeof window !== "undefined") {
                  const url = new URL(window.location.href);
                  if (url.searchParams.has("statusId")) {
                    url.searchParams.delete("statusId");
                    window.history.replaceState(
                      null,
                      "",
                      url.pathname + url.search
                    );
                  }
                }
              }}
              onBack={() => setStatusActive(false)}
              onShareStatus={handleShareStatus}
              onOpenChatWithUser={async (author) => {
                if (author.id === currentUser.id) return;
                await handleSelectUser({
                  id: author.id,
                  name: author.name,
                  username: author.username,
                  avatarUrl: author.avatarUrl,
                  bio: "",
                  online: false,
                  lastSeen: new Date().toISOString(),
                });
              }}
            />
          ) : (
            <ChatInitPage onNewChat={() => setOpen(true)} />
          )}
        </div>
      </div>

      {/* New Chat Modal */}
      <ChatSarchModal
        open={open}
        onOpenChange={setOpen}
        onSelectUser={handleSelectUser}
      />

      {/* Create Group Modal */}
      <CreateGroupModal
        open={createGroupOpen}
        onOpenChange={setCreateGroupOpen}
        onGroupCreated={handleGroupCreated}
      />

      {/* Conversation Details Sidebar */}
      {selectedChat && (
        <ConversationDetailsSidebar
          open={conversationDetailsOpen}
          onOpenChange={setConversationDetailsOpen}
          chat={selectedChat}
          currentUserId={currentUser.id}
          messages={messages[selectedChat.id] ?? []}
          participants={participantsByConversation[selectedChat.id] ?? []}
          isLoadingMessages={loadingMessagesFor === selectedChat.id}
          onTogglePin={handleTogglePin}
          onToggleMute={handleToggleMute}
          onGroupUpdated={(updated) => {
            setChats((prev) =>
              prev.map((c) =>
                c.id === updated.id
                  ? { ...c, ...updated, pinned: c.pinned, muted: c.muted }
                  : c
              )
            );
            setSelectedChat((prev) =>
              prev && prev.id === updated.id
                ? { ...prev, ...updated, pinned: prev.pinned, muted: prev.muted }
                : prev
            );
          }}
          onParticipantsUpdated={(updatedList) => {
            setParticipantsByConversation((prev) => ({
              ...prev,
              [selectedChat.id]: updatedList,
            }));
            setChats((prev) =>
              prev.map((c) =>
                c.id === selectedChat.id
                  ? { ...c, memberCount: updatedList.length }
                  : c
              )
            );
            setSelectedChat((prev) =>
              prev && prev.id === selectedChat.id
                ? { ...prev, memberCount: updatedList.length }
                : prev
            );
          }}
          onGroupRemoved={(convId) => {
            setChats((prev) => prev.filter((c) => c.id !== convId));
            setSelectedChat((prev) =>
              prev && prev.id === convId ? null : prev
            );
            setConversationDetailsOpen(false);
          }}
          onBlockUser={handleBlockUser}
          onUnblockUser={handleUnblockUser}
          onStartCall={handleStartCall}
          callDisabled={
            webRtcCall.callState !== "idle" ||
            groupCall.groupCallState !== "idle" ||
            Boolean(groupCall.activeCallsByConversation[selectedChat.id])
          }
        />
      )}

      {/* Audio/Video Call Overlay */}
      <CallOverlay
        callState={webRtcCall.callState}
        activeCall={webRtcCall.activeCall}
        remotePeer={webRtcCall.remotePeer}
        localStream={webRtcCall.localStream}
        remoteStream={webRtcCall.remoteStream}
        isMuted={webRtcCall.isMuted}
        isCameraOff={webRtcCall.isCameraOff}
        isSwitchingCamera={webRtcCall.isSwitchingCamera}
        isScreenSharing={webRtcCall.isScreenSharing}
        elapsedSeconds={webRtcCall.elapsedSeconds}
        endReason={webRtcCall.endReason}
        callError={webRtcCall.callError}
        peerDisconnected={webRtcCall.peerDisconnected}
        isRecipientRinging={webRtcCall.isRecipientRinging}
        audioOutputDevices={webRtcCall.audioOutputDevices}
        activeAudioOutputId={webRtcCall.activeAudioOutputId}
        videoQuality={webRtcCall.videoQuality}
        callStats={webRtcCall.callStats}
        localAudioLevel={webRtcCall.localAudioLevel}
        remoteAudioLevel={webRtcCall.remoteAudioLevel}
        onAccept={() => void webRtcCall.acceptIncomingCall()}
        onReject={webRtcCall.rejectIncomingCall}
        onEnd={webRtcCall.endActiveCall}
        onToggleMute={webRtcCall.toggleMute}
        onToggleCamera={webRtcCall.toggleCamera}
        onSwitchCamera={() => void webRtcCall.switchCamera()}
        onToggleScreenShare={() => void webRtcCall.toggleScreenShare()}
        onSelectAudioOutput={(deviceId) =>
          void webRtcCall.selectAudioOutput(deviceId)
        }
      />

      <ForwardMessageModal
        open={Boolean(forwardingMessage)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setForwardingMessage(null);
        }}
        message={forwardingMessage}
        chats={chats}
        onForward={handleForwardMessage}
      />

      <StarredMessagesModal
        open={starredModalOpen}
        onOpenChange={setStarredModalOpen}
        chats={chats}
        onSelectConversation={(convId) => {
          const target = chats.find((c) => c.id === convId);
          if (target) void handleSelectChat(target);
        }}
        onUnstar={(msgId) => handleToggleStarMessage(msgId, false)}
      />

      <PrivacySettingsModal
        open={settingsModalOpen}
        onOpenChange={setSettingsModalOpen}
        settings={currentUser.settings ?? DEFAULT_SETTINGS}
        wallpaperId={wallpaperId}
        onChangeWallpaper={handleChangeWallpaper}
        onUpdateSettings={handleUpdateSettings}
      />

      <SecurityDevicesModal
        open={securityModalOpen}
        onOpenChange={setSecurityModalOpen}
        e2ee={e2eeRef.current}
        peerUser={
          selectedChat?.type === "private" && selectedChat.participant
            ? {
                id: selectedChat.participant.id,
                name: selectedChat.participant.name,
                username: selectedChat.participant.username,
              }
            : null
        }
      />

      {/* Group Audio/Video Call Overlay */}
      <GroupCallOverlay
        currentUserId={currentUser.id}
        groupCallState={groupCall.groupCallState}
        activeGroupCall={groupCall.activeGroupCall}
        incomingGroupCall={groupCall.incomingGroupCall}
        participants={groupCall.participants}
        localStream={groupCall.localStream}
        remoteStreams={groupCall.remoteStreams}
        speakingUsers={groupCall.speakingUsers}
        audioLevels={groupCall.audioLevels}
        isMuted={groupCall.isMuted}
        isCameraOff={groupCall.isCameraOff}
        isIncomingVideoDisabled={groupCall.isIncomingVideoDisabled}
        isSwitchingCamera={groupCall.isSwitchingCamera}
        elapsedSeconds={groupCall.elapsedSeconds}
        endReason={groupCall.endReason}
        callError={groupCall.callError}
        videoQuality={groupCall.videoQuality}
        audioOutputDevices={groupCall.audioOutputDevices}
        selectedAudioOutputId={groupCall.selectedAudioOutputId}
        onSelectAudioOutput={groupCall.setSelectedAudioOutputId}
        onJoinIncoming={(callId) => void groupCall.joinGroupCall({ callId })}
        onDeclineIncoming={groupCall.declineIncomingGroupCall}
        onLeave={groupCall.leaveGroupCall}
        onEndForAll={groupCall.endGroupCallForAll}
        onToggleMute={() => void groupCall.toggleMute()}
        onToggleCamera={() => void groupCall.toggleCamera()}
        onToggleIncomingVideo={() => void groupCall.toggleIncomingVideo()}
        onSwitchCamera={() => void groupCall.switchCamera()}
      />
    </div>
  );
};

export default ChatLayout;
