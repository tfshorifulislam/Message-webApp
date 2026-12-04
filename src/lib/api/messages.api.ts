import type {
  Message,
  MessageStatus,
  PaginationMeta,
  SendMessageInput,
} from "@/types/chat";
import { apiRequest } from "./client";

type ListMessagesResponse = {
  success: boolean;
  data: Message[];
  pagination: PaginationMeta;
};

type DataResponse<T> = {
  success: boolean;
  data: T;
};

export type ListMessagesParams = {
  page?: number;
  limit?: number;
};

export async function getMessages(
  conversationId: string,
  params: ListMessagesParams = {}
): Promise<{ items: Message[]; pagination: PaginationMeta }> {
  const response = await apiRequest<ListMessagesResponse>(
    `/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "GET",
      query: {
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

export async function sendMessage(
  conversationId: string,
  input: SendMessageInput
): Promise<Message> {
  const response = await apiRequest<DataResponse<Message>>(
    `/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      body: input,
    }
  );
  return response.data;
}

export async function markConversationRead(
  conversationId: string
): Promise<{ conversationId: string; updatedMessageIds: string[] }> {
  const response = await apiRequest<
    DataResponse<{ conversationId: string; updatedMessageIds: string[] }>
  >(`/conversations/${encodeURIComponent(conversationId)}/read`, {
    method: "PATCH",
  });
  return response.data;
}

export async function editMessage(
  messageId: string,
  content: string
): Promise<Message> {
  const response = await apiRequest<DataResponse<Message>>(
    `/messages/${encodeURIComponent(messageId)}`,
    {
      method: "PATCH",
      body: { content },
    }
  );
  return response.data;
}

export async function deleteMessage(messageId: string): Promise<Message> {
  const response = await apiRequest<DataResponse<Message>>(
    `/messages/${encodeURIComponent(messageId)}`,
    {
      method: "DELETE",
    }
  );
  return response.data;
}

export async function markMessageRead(
  messageId: string
): Promise<{ messageId: string; conversationId: string; status: MessageStatus }> {
  const response = await apiRequest<
    DataResponse<{
      messageId: string;
      conversationId: string;
      status: MessageStatus;
    }>
  >(`/messages/${encodeURIComponent(messageId)}/read`, {
    method: "PATCH",
  });
  return response.data;
}
