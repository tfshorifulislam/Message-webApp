export type PublicUser = {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  bio: string;
  online: boolean;
  lastSeen: string;
};

export type AuthUser = PublicUser & {
  email: string;
  createdAt: string;
};

export type ConversationParticipant = {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  online: boolean;
  lastSeen: string;
  joinedAt: string;
  lastReadAt: string | null;
};

export type ChatParticipant = {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  online: boolean;
  lastSeen: string;
};

export type Chat = {
  id: string;
  type: "private" | "group";
  name: string;
  username: string;
  avatar: string | null;
  lastMessage: string;
  lastMessageAt: string | null;
  unreadCount: number;
  online: boolean;
  pinned: boolean;
  participant: ChatParticipant | null;
  createdAt: string;
  updatedAt: string;
};

export type MessageStatus = "sending" | "sent" | "delivered" | "read";
export type MessageContentType = "text" | "image" | "file";

export type Message = {
  id: string;
  conversationId: string;
  senderId: string;
  replyToId: string | null;
  content: string;
  messageType: MessageContentType;
  status: MessageStatus;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type PaginationMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type SendMessageInput = {
  content: string;
  messageType?: MessageContentType;
  replyToId?: string;
};

export type RightPannelProps = {
  currentUser: AuthUser;
  onNewChat: () => void;
  onSelectChat: (chat: Chat) => void;
  selectedChatId: string | null;
  chats: Chat[];
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onUpdateProfile: (input: {
    name?: string;
    username?: string;
    bio?: string;
  }) => Promise<void>;
  onLogout: () => Promise<void>;
};

export type ChatConversationListProps = {
  chats: Chat[];
  onSelectChat: (chat: Chat) => void;
  selectedChatId: string | null;
};

export type ChatConversationViewProps = {
  chat: Chat;
  currentUserId: string;
  messages: Message[];
  isLoadingMessages?: boolean;
  isTyping?: boolean;
  onSendMessage: (content: string) => void;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onTogglePin: (conversationId: string, pinned: boolean) => Promise<void>;
  onTypingChange?: (isTyping: boolean) => void;
};

export type ChatMessageInputProps = {
  onSend: (message: string) => void;
  onTypingChange?: (isTyping: boolean) => void;
};

export type ChatMessageListProps = {
  messages: Message[];
  currentUserId: string;
  isLoading?: boolean;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
};

export type ChatSarchModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectUser: (user: PublicUser) => Promise<void>;
};

export type ChatSearchProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
};

export type SearchModal = {
  onNewChat: () => void;
};
