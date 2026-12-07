import type { Ref } from "react";

export type PublicUser = {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  bio: string;
  online: boolean;
  lastSeen: string | null;
  isBlocked?: boolean;
  blockedByMe?: boolean;
};

export type UserPrivacySettings = {
  showLastSeen: boolean;
  showOnlineStatus: boolean;
  showReadReceipts: boolean;
  soundsEnabled: boolean;
  desktopNotifications: boolean;
  previewText: boolean;
};

export type AuthUser = PublicUser & {
  email: string;
  createdAt: string;
  settings?: UserPrivacySettings;
};

export type ConversationRole = "admin" | "member";

export type ConversationParticipant = {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  role: ConversationRole;
  online: boolean;
  lastSeen: string | null;
  joinedAt: string;
  lastReadAt: string | null;
};

export type ChatParticipant = {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  online: boolean;
  lastSeen: string | null;
};

export type MessageRequestStatus = "pending" | "accepted" | "rejected";
export type RelationshipStatus = "pending" | "accepted" | "blocked";

export type Chat = {
  id: string;
  type: "private" | "group";
  name: string;
  username: string;
  avatar: string | null;
  description: string;
  createdBy: string | null;
  memberCount: number;
  currentUserRole: ConversationRole | null;
  relationshipStatus?: RelationshipStatus;
  blockedBy?: string | null;
  requestStatus?: MessageRequestStatus;
  requestInitiatorId?: string | null;
  requestMessageCount?: number;
  requestCharCount?: number;
  lastMessage: string;
  lastMessageAt: string | null;
  unreadCount: number;
  online: boolean;
  pinned: boolean;
  muted?: boolean;
  archived?: boolean;
  disappearingTtlSeconds?: number | null;
  participant: ChatParticipant | null;
  createdAt: string;
  updatedAt: string;
};

export type MessageStatus = "sending" | "sent" | "delivered" | "read";
export type MessageContentType = "text" | "image" | "file" | "voice" | "system";

export type VoiceMessageMetadata = {
  id: string;
  mimeType: string;
  durationMs: number;
  byteSize: number;
  waveform: number[];
  url: string;
};

export type MessageAttachmentMetadata = {
  id: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  url: string;
};

export type MessageReactionSummary = {
  emoji: string;
  count: number;
  userIds: string[];
  reactedByMe: boolean;
};

export type EncryptedEnvelope = {
  recipientUserId: string;
  recipientDeviceId: number;
  type: number;
  body: string;
};

export type SharedStatusMetadata = {
  statusId: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
};

export type Message = {
  id: string;
  clientKey?: string;
  conversationId: string;
  senderId: string;
  replyToId: string | null;
  content: string;
  messageType: MessageContentType;
  isEncrypted?: boolean;
  encryptionVersion?: number | null;
  senderDeviceId?: number | null;
  encryptedEnvelopes?: EncryptedEnvelope[] | null;
  decryptionError?: string | null;
  voice?: VoiceMessageMetadata | null;
  attachment?: MessageAttachmentMetadata | null;
  reactions?: MessageReactionSummary[];
  isPinned?: boolean;
  pinnedBy?: string | null;
  pinnedAt?: string | null;
  isStarred?: boolean;
  forwardedFromId?: string | null;
  isForwarded?: boolean;
  sharedStatus?: SharedStatusMetadata | null;
  expiresAt?: string | null;
  localAudioUrl?: string;
  localPreviewUrl?: string;
  encryptedMedia?: {
    keyBase64: string;
    ivBase64: string;
    sha256Base64: string;
    fileName: string;
    mimeType: string;
    byteSize: number;
    durationMs?: number;
    waveform?: number[];
  } | null;
  status: MessageStatus;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type AttachmentDraftPayload = {
  file: Blob;
  fileName: string;
  mimeType: string;
  caption?: string;
};

export type VoiceDraftPayload = {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  waveform: number[];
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
  isEncrypted?: boolean;
  encryptionVersion?: number;
  senderDeviceId?: number;
  encryptedEnvelopes?: EncryptedEnvelope[];
  attachmentToken?: string;
};

export type CallType = "audio" | "video";

export type CallStatus =
  | "ringing"
  | "accepted"
  | "completed"
  | "missed"
  | "rejected"
  | "cancelled"
  | "failed"
  | "busy";

export type CallUiState =
  | "idle"
  | "calling"
  | "ringing"
  | "connecting"
  | "connected"
  | "ended";

export type CallParticipantProfile = {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
};

export type CallRecord = {
  id: string;
  conversationId: string;
  callerId: string;
  receiverId: string | null;
  callType: CallType;
  status: CallStatus;
  isGroup?: boolean;
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number;
  createdAt: string;
  caller?: CallParticipantProfile;
  receiver?: CallParticipantProfile;
};

export type GroupCallConnectionStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected";

export type GroupCallParticipant = {
  userId: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  isMuted: boolean;
  isCameraOff: boolean;
  isSpeaking?: boolean;
  connectionStatus: GroupCallConnectionStatus;
  joinedAt: string;
};

export type ActiveGroupCallSummary = {
  callId: string;
  conversationId: string;
  conversationName: string;
  roomName?: string;
  callerId: string;
  callType: CallType;
  startedAt: string;
  participantCount: number;
  participants: GroupCallParticipant[];
};

export type GroupCallUiState =
  | "idle"
  | "ringing"
  | "connecting"
  | "connected"
  | "ended";

export type IceServerConfig = {
  urls: string | string[];
  username?: string;
  credential?: string;
};

export type RightPannelProps = {
  currentUser: AuthUser;
  onNewChat: () => void;
  onNewGroup: () => void;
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
  isLoadingChats?: boolean;
  onTogglePin: (conversationId: string, pinned: boolean) => Promise<void>;
  onToggleMute: (conversationId: string, muted: boolean) => Promise<void>;
  onToggleArchive?: (conversationId: string, archived: boolean) => Promise<void>;
  onMarkRead: (conversationId: string) => Promise<void>;
  onLeaveGroup: (conversationId: string) => Promise<void>;
  onDeleteGroup: (conversationId: string) => Promise<void>;
  onDeleteConversation: (conversationId: string) => Promise<void>;
  onOpenStarredMessages?: () => void;
  onOpenSettings?: () => void;
  onOpenSecurity?: () => void;
  onOpenStatus?: () => void;
  isStatusActive?: boolean;
  draftsByConversation?: Record<string, string>;
  onError: (message: string) => void;
};

export type ChatConversationListProps = {
  chats: Chat[];
  onSelectChat: (chat: Chat) => void;
  selectedChatId: string | null;
  isLoading?: boolean;
  hasSearch?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  onPinToggle?: (chat: Chat) => void;
  onMuteToggle?: (chat: Chat) => void;
  onArchiveToggle?: (chat: Chat) => void;
  onMarkRead?: (chat: Chat) => void;
  onLeaveGroup?: (chat: Chat) => void;
  onDeleteGroup?: (chat: Chat) => void;
  onDeleteConversation?: (chat: Chat) => void;
  draftsByConversation?: Record<string, string>;
  currentUserId?: string;
};

export type ChatConversationViewProps = {
  chat: Chat;
  currentUserId: string;
  messages: Message[];
  participants?: ConversationParticipant[];
  isLoadingMessages?: boolean;
  isTyping?: boolean;
  typingUserNames?: string[];
  replyingTo?: Message | null;
  onReplyMessage?: (message: Message) => void;
  onCancelReply?: () => void;
  onSendMessage: (content: string) => void;
  onSendVoiceMessage?: (voice: VoiceDraftPayload) => Promise<void> | void;
  onSendAttachment?: (
    attachment: AttachmentDraftPayload,
    onProgress?: (percent: number) => void
  ) => Promise<void> | void;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onToggleReaction?: (messageId: string, emoji: string) => Promise<void>;
  onTogglePinMessage?: (messageId: string, pinned: boolean) => Promise<void>;
  onToggleStarMessage?: (messageId: string, starred: boolean) => Promise<void>;
  onForwardMessage?: (message: Message) => void;
  onOpenSharedStatus?: (statusId: string) => void;
  onTogglePin: (conversationId: string, pinned: boolean) => Promise<void>;
  onToggleMute?: (conversationId: string, muted: boolean) => Promise<void>;
  onToggleArchive?: (conversationId: string, archived: boolean) => Promise<void>;
  onSetDisappearing?: (conversationId: string, ttlSeconds: number | null) => Promise<void>;
  onAcceptRequest?: (conversationId: string) => Promise<void>;
  onRejectRequest?: (conversationId: string) => Promise<void>;
  onBlockUser?: (userId: string) => Promise<void>;
  onUnblockUser?: (userId: string) => Promise<void>;
  onReportUser?: (userId: string, reason: string, details: string) => Promise<void>;
  onTypingChange?: (isTyping: boolean) => void;
  draftValue?: string;
  onDraftChange?: (value: string) => void;
  wallpaperId?: string;
  onOpenConversationDetails?: () => void;
  onOpenSecurity?: () => void;
  onStartCall?: (callType: CallType) => void;
  onJoinGroupCall?: (callId: string) => void;
  activeGroupCall?: ActiveGroupCallSummary | null;
  isCallActive?: boolean;
  calls?: CallRecord[];
  onBack?: () => void;
  hasOlderMessages?: boolean;
  isLoadingOlder?: boolean;
  onLoadOlder?: () => void;
};

export type ChatMessageInputProps = {
  onSend: (message: string) => void;
  onSendVoice?: (voice: VoiceDraftPayload) => Promise<void> | void;
  onSendAttachment?: (
    attachment: AttachmentDraftPayload,
    onProgress?: (percent: number) => void
  ) => Promise<void> | void;
  onTypingChange?: (isTyping: boolean) => void;
  draftValue?: string;
  onDraftChange?: (value: string) => void;
  replyingTo?: Message | null;
  replySenderName?: string | null;
  onCancelReply?: () => void;
  disabled?: boolean;
  disabledReason?: string | null;
  maxMessages?: number | null;
  usedMessages?: number;
  maxCharacters?: number | null;
  usedCharacters?: number;
};

export type ChatMessageListProps = {
  messages: Message[];
  calls?: CallRecord[];
  currentUserId: string;
  isGroup?: boolean;
  participants?: ConversationParticipant[];
  isLoading?: boolean;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onReplyMessage?: (message: Message) => void;
  onToggleReaction?: (messageId: string, emoji: string) => Promise<void>;
  onTogglePinMessage?: (messageId: string, pinned: boolean) => Promise<void>;
  onToggleStarMessage?: (messageId: string, starred: boolean) => Promise<void>;
  onForwardMessage?: (message: Message) => void;
  onOpenSharedStatus?: (statusId: string) => void;
  highlightedMessageId?: string | null;
  hasOlderMessages?: boolean;
  isLoadingOlder?: boolean;
  onLoadOlder?: () => void;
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
  inputRef?: Ref<HTMLInputElement>;
  className?: string;
};

export type SearchModal = {
  onNewChat: () => void;
};

export type StatusType = "text" | "image" | "video";

export type VideoStatusQuota = {
  limit: number;
  used: number;
  remaining: number;
};

export type StatusAuthor = {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
};

export type MusicLanguage = "Bangla" | "Hindi" | "English";

export type MusicTrack = {
  id: string;
  title: string;
  artist: string;
  language: MusicLanguage;
  genre: string;
  mood: string;
  durationSeconds: number;
  audioUrl: string;
  coverImageUrl: string | null;
  licenseType: string;
  source: string;
  isTrending: boolean;
  playCount: number;
};

export type StatusMusicSelection = {
  trackId: string;
  startSeconds: number;
  endSeconds: number;
  track: MusicTrack;
};

export type StatusItem = {
  id: string;
  userId: string;
  type: StatusType;
  textContent: string | null;
  backgroundColor: string | null;
  imageUrl: string | null;
  imageMimeType: string | null;
  imageByteSize: number | null;
  videoUrl?: string | null;
  videoMimeType?: string | null;
  videoByteSize?: number | null;
  videoDurationSeconds?: number | null;
  videoWidth?: number | null;
  videoHeight?: number | null;
  visibility: "public";
  expiresAt: string;
  createdAt: string;
  reactionCount?: number;
  reactedByMe?: boolean;
  music?: StatusMusicSelection | null;
  author: StatusAuthor;
};

export type PaginatedStatuses = {
  items: StatusItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};
