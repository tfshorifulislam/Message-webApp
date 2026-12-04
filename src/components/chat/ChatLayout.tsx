"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import ChatRightPannel from "./ChatRightPannel";
import ChatInitPage from "./ChatInitPage";
import ChatSarchModal from "./ChatSarchModal";
import ChatConversationView from "./ChatConversationView";

import {
  ApiError,
  createConversation,
  deleteMessage,
  editMessage,
  getConversation,
  getCurrentAuthUser,
  getMessages,
  listConversations,
  logout,
  markConversationRead,
  pinConversation,
  sendMessage,
  updateMyProfile,
} from "@/lib/api";
import {
  connectSocket,
  disconnectSocket,
  emitMessageRead,
  emitMessageSend,
  emitTypingStart,
  emitTypingStop,
  joinConversationRoom,
  SOCKET_EVENTS,
  type ConversationReadPayload,
  type MessageDeletedPayload,
  type MessageStatusPayload,
  type TypingPayload,
  type UserOfflinePayload,
  type UserOnlinePayload,
} from "@/lib/socket";

import type { AuthUser, Chat, Message, PublicUser } from "@/types/chat";

function upsertMessageList(list: Message[], incoming: Message): Message[] {
  const index = list.findIndex((m) => m.id === incoming.id);
  if (index !== -1) {
    const next = [...list];
    next[index] = incoming;
    return next;
  }
  return [...list, incoming];
}

const ChatLayout = () => {
  const router = useRouter();

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [open, setOpen] = useState(false);

  const [selectedChat, setSelectedChat] = useState<Chat | null>(null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [messages, setMessages] = useState<Record<string, Message[]>>({});
  const [loadingMessagesFor, setLoadingMessagesFor] = useState<string | null>(
    null
  );
  const [typingByConversation, setTypingByConversation] = useState<
    Record<string, boolean>
  >({});
  const [searchQuery, setSearchQuery] = useState("");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const selectedChatIdRef = useRef<string | null>(null);
  const currentUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    selectedChatIdRef.current = selectedChat?.id ?? null;
  }, [selectedChat]);

  useEffect(() => {
    currentUserIdRef.current = currentUser?.id ?? null;
  }, [currentUser]);

  // 1. Verify authentication and load initial conversations
  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const { user } = await getCurrentAuthUser();
        if (cancelled) return;

        setCurrentUser(user);

        const { items } = await listConversations({ limit: 50 });
        if (!cancelled) {
          setChats(items);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace("/login");
          return;
        }
        setErrorBanner(
          err instanceof Error ? err.message : "Failed to load chat session"
        );
      } finally {
        if (!cancelled) {
          setAuthLoading(false);
        }
      }
    }

    void init();

    return () => {
      cancelled = true;
    };
  }, [router]);

  // 2. Connect Socket.IO once authenticated
  useEffect(() => {
    if (!currentUser) return;

    const socket = connectSocket();

    const handleNewMessage = (incoming: Message) => {
      setMessages((prev) => {
        const existing = prev[incoming.conversationId] ?? [];
        return {
          ...prev,
          [incoming.conversationId]: upsertMessageList(existing, incoming),
        };
      });

      const isCurrentChat =
        selectedChatIdRef.current === incoming.conversationId;
      const isFromOther = incoming.senderId !== currentUserIdRef.current;

      if (isCurrentChat && isFromOther) {
        emitMessageRead(incoming.id);
      }

      setChats((prev) => {
        const exists = prev.some((c) => c.id === incoming.conversationId);
        if (!exists) {
          void getConversation(incoming.conversationId)
            .then((conv) => {
              setChats((curr) =>
                curr.some((c) => c.id === conv.id) ? curr : [conv, ...curr]
              );
            })
            .catch(() => {});
          return prev;
        }

        return prev.map((chat) => {
          if (chat.id !== incoming.conversationId) return chat;
          return {
            ...chat,
            lastMessage: incoming.deletedAt
              ? "Message deleted"
              : incoming.content,
            lastMessageAt: incoming.createdAt,
            unreadCount:
              isCurrentChat || !isFromOther ? 0 : chat.unreadCount + 1,
          };
        });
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
        [payload.conversationId]: true,
      }));
    };

    const handleTypingStop = (payload: TypingPayload) => {
      if (payload.userId === currentUserIdRef.current) return;
      setTypingByConversation((prev) => ({
        ...prev,
        [payload.conversationId]: false,
      }));
    };

    const handleUserOnline = (payload: UserOnlinePayload) => {
      setChats((prev) =>
        prev.map((chat) =>
          chat.participant?.id === payload.userId
            ? {
                ...chat,
                online: true,
                participant: { ...chat.participant, online: true },
              }
            : chat
        )
      );
      setSelectedChat((prev) =>
        prev && prev.participant?.id === payload.userId
          ? {
              ...prev,
              online: true,
              participant: { ...prev.participant, online: true },
            }
          : prev
      );
    };

    const handleUserOffline = (payload: UserOfflinePayload) => {
      setChats((prev) =>
        prev.map((chat) =>
          chat.participant?.id === payload.userId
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
        prev && prev.participant?.id === payload.userId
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
    };

    socket.on(SOCKET_EVENTS.MESSAGE_NEW, handleNewMessage);
    socket.on(SOCKET_EVENTS.MESSAGE_UPDATED, handleMessageUpdated);
    socket.on(SOCKET_EVENTS.MESSAGE_DELETED, handleMessageDeleted);
    socket.on(SOCKET_EVENTS.MESSAGE_STATUS, handleMessageStatus);
    socket.on(SOCKET_EVENTS.CONVERSATION_READ, handleConversationRead);
    socket.on(SOCKET_EVENTS.TYPING_START, handleTypingStart);
    socket.on(SOCKET_EVENTS.TYPING_STOP, handleTypingStop);
    socket.on(SOCKET_EVENTS.USER_ONLINE, handleUserOnline);
    socket.on(SOCKET_EVENTS.USER_OFFLINE, handleUserOffline);

    return () => {
      socket.off(SOCKET_EVENTS.MESSAGE_NEW, handleNewMessage);
      socket.off(SOCKET_EVENTS.MESSAGE_UPDATED, handleMessageUpdated);
      socket.off(SOCKET_EVENTS.MESSAGE_DELETED, handleMessageDeleted);
      socket.off(SOCKET_EVENTS.MESSAGE_STATUS, handleMessageStatus);
      socket.off(SOCKET_EVENTS.CONVERSATION_READ, handleConversationRead);
      socket.off(SOCKET_EVENTS.TYPING_START, handleTypingStart);
      socket.off(SOCKET_EVENTS.TYPING_STOP, handleTypingStop);
      socket.off(SOCKET_EVENTS.USER_ONLINE, handleUserOnline);
      socket.off(SOCKET_EVENTS.USER_OFFLINE, handleUserOffline);
      disconnectSocket();
    };
  }, [currentUser]);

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
    setSelectedChat({ ...chat, unreadCount: 0 });
    setErrorBanner(null);

    setChats((prev) =>
      prev.map((item) =>
        item.id === chat.id ? { ...item, unreadCount: 0 } : item
      )
    );

    joinConversationRoom(chat.id);
    setLoadingMessagesFor(chat.id);

    try {
      const { items } = await getMessages(chat.id, { limit: 50 });
      setMessages((prev) => ({
        ...prev,
        [chat.id]: items,
      }));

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

  // Send message (Socket.IO with REST fallback, deduplicated by message id)
  const handleSendMessage = (content: string) => {
    if (!selectedChat || !currentUser || !content.trim()) return;

    const conversationId = selectedChat.id;
    const trimmed = content.trim();
    const tempId = `temp-${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    const optimisticMessage: Message = {
      id: tempId,
      conversationId,
      senderId: currentUser.id,
      replyToId: null,
      content: trimmed,
      messageType: "text",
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
      setMessages((prev) => {
        const current = prev[conversationId] ?? [];
        const withoutTemp = current.filter((m) => m.id !== tempId);
        return {
          ...prev,
          [conversationId]: upsertMessageList(withoutTemp, saved),
        };
      });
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

    const socket = connectSocket();
    if (socket.connected) {
      emitMessageSend({ conversationId, content: trimmed }, (ack) => {
        if (ack.ok && ack.data) {
          reconcileSentMessage(ack.data);
        } else {
          removeTempOnError(ack.error || "Failed to send message");
        }
      });
    } else {
      void sendMessage(conversationId, { content: trimmed })
        .then(reconcileSentMessage)
        .catch((err) => {
          removeTempOnError(
            err instanceof Error ? err.message : "Failed to send message"
          );
        });
    }
  };

  const handleEditMessage = async (messageId: string, content: string) => {
    const updated = await editMessage(messageId, content);
    setMessages((prev) => {
      const list = prev[updated.conversationId] ?? [];
      return {
        ...prev,
        [updated.conversationId]: list.map((m) =>
          m.id === updated.id ? updated : m
        ),
      };
    });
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

  const handleLogout = async () => {
    await logout();
    disconnectSocket();
    router.replace("/login");
  };

  if (authLoading || !currentUser) {
    return (
      <div className="flex h-screen items-center justify-center">
        <p className="text-sm text-muted-foreground">Loading Callink...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex h-screen max-w-7xl flex-col overflow-hidden border">
      {errorBanner && (
        <div className="flex items-center justify-between border-b bg-destructive/10 px-4 py-2 text-xs text-destructive">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="cursor-pointer font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Conversation Sidebar */}
        <ChatRightPannel
          currentUser={currentUser}
          onNewChat={() => setOpen(true)}
          onSelectChat={(chat) => void handleSelectChat(chat)}
          selectedChatId={selectedChat?.id ?? null}
          chats={filteredChats}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onUpdateProfile={handleUpdateProfile}
          onLogout={handleLogout}
        />

        {/* Conversation View */}
        <div className="flex min-w-0 flex-1">
          {selectedChat ? (
            <ChatConversationView
              chat={selectedChat}
              currentUserId={currentUser.id}
              messages={messages[selectedChat.id] ?? []}
              isLoadingMessages={loadingMessagesFor === selectedChat.id}
              isTyping={Boolean(typingByConversation[selectedChat.id])}
              onSendMessage={handleSendMessage}
              onEditMessage={handleEditMessage}
              onDeleteMessage={handleDeleteMessage}
              onTogglePin={handleTogglePin}
              onTypingChange={handleTypingChange}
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
    </div>
  );
};

export default ChatLayout;
