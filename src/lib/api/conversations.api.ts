import type {
  Chat,
  ConversationParticipant,
  PaginationMeta,
} from "@/types/chat";
import { apiRequest } from "./client";

type ListConversationsResponse = {
  success: boolean;
  data: Chat[];
  pagination: PaginationMeta;
};

type CreateConversationResponse = {
  success: boolean;
  created: boolean;
  data: Chat;
};

type DataResponse<T> = {
  success: boolean;
  data: T;
};

type PinConversationResponse = {
  success: boolean;
  message: string;
};

export type ListConversationsParams = {
  search?: string;
  page?: number;
  limit?: number;
};

export type CreateConversationInput =
  | { participantId: string; username?: never }
  | { username: string; participantId?: never };

export async function listConversations(
  params: ListConversationsParams = {}
): Promise<{ items: Chat[]; pagination: PaginationMeta }> {
  const response = await apiRequest<ListConversationsResponse>(
    "/conversations",
    {
      method: "GET",
      query: {
        search: params.search,
        page: params.page,
        limit: params.limit,
      },
    }
  );

  return {
    items: response.data,
    pagination: response.pagination,
  };
}

export async function createConversation(
  input: CreateConversationInput
): Promise<{ conversation: Chat; created: boolean }> {
  const response = await apiRequest<CreateConversationResponse>(
    "/conversations",
    {
      method: "POST",
      body: input,
    }
  );

  return {
    conversation: response.data,
    created: response.created,
  };
}

export async function getConversation(conversationId: string): Promise<Chat> {
  const response = await apiRequest<DataResponse<Chat>>(
    `/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: "GET",
    }
  );
  return response.data;
}

export async function getConversationParticipants(
  conversationId: string
): Promise<ConversationParticipant[]> {
  const response = await apiRequest<DataResponse<ConversationParticipant[]>>(
    `/conversations/${encodeURIComponent(conversationId)}/participants`,
    {
      method: "GET",
    }
  );
  return response.data;
}

export async function deleteConversation(conversationId: string): Promise<void> {
  await apiRequest<PinConversationResponse>(
    `/conversations/${encodeURIComponent(conversationId)}/for-me`,
    {
      method: "DELETE",
    }
  );
}

export async function pinConversation(
  conversationId: string,
  pinned: boolean
): Promise<void> {
  await apiRequest<PinConversationResponse>(
    `/conversations/${encodeURIComponent(conversationId)}/pin`,
    {
      method: "PATCH",
      body: { pinned },
    }
  );
}

export async function muteConversation(
  conversationId: string,
  muted: boolean
): Promise<void> {
  await apiRequest<PinConversationResponse>(
    `/conversations/${encodeURIComponent(conversationId)}/mute`,
    {
      method: "PATCH",
      body: { muted },
    }
  );
}

export async function acceptMessageRequest(
  conversationId: string
): Promise<Chat> {
  const response = await apiRequest<DataResponse<Chat>>(
    `/conversations/${encodeURIComponent(conversationId)}/request/accept`,
    {
      method: "POST",
    }
  );
  return response.data;
}

export async function rejectMessageRequest(
  conversationId: string
): Promise<void> {
  await apiRequest<PinConversationResponse>(
    `/conversations/${encodeURIComponent(conversationId)}/request/reject`,
    {
      method: "POST",
    }
  );
}


export async function archiveConversation(
  conversationId: string,
  archived: boolean
): Promise<void> {
  await apiRequest<PinConversationResponse>(
    `/conversations/${encodeURIComponent(conversationId)}/archive`,
    {
      method: "PATCH",
      body: { archived },
    }
  );
}

export async function setDisappearingMessages(
  conversationId: string,
  ttlSeconds: number | null
): Promise<{ conversationId: string; disappearingTtlSeconds: number | null }> {
  const response = await apiRequest<
    DataResponse<{ conversationId: string; disappearingTtlSeconds: number | null }>
  >(`/conversations/${encodeURIComponent(conversationId)}/disappearing`, {
    method: "PATCH",
    body: { ttlSeconds },
  });
  return response.data;
}
