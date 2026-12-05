import type {
  Message,
  MessageStatus,
  PaginationMeta,
  SendMessageInput,
} from "@/types/chat";
import { API_BASE_URL, apiRequest } from "./client";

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

export async function sendVoiceMessage(
  conversationId: string,
  input: {
    blob: Blob;
    mimeType: string;
    durationMs: number;
    waveform: number[];
    replyToId?: string;
  }
): Promise<Message> {
  const normalizedContentType =
    (input.mimeType || input.blob.type || "audio/webm")
      .split(";")[0]
      ?.trim() || "audio/webm";

  const response = await apiRequest<DataResponse<Message>>(
    `/conversations/${encodeURIComponent(conversationId)}/voice`,
    {
      method: "POST",
      body: input.blob,
      headers: {
        "Content-Type": normalizedContentType,
      },
      query: {
        durationMs: Math.max(0, Math.round(input.durationMs)),
        waveform: JSON.stringify(input.waveform),
        replyToId: input.replyToId,
      },
    }
  );
  return response.data;
}

const voiceAudioObjectUrlCache = new Map<string, string>();
const inflightVoiceFetches = new Map<string, Promise<string>>();

export function resolveVoiceAudioUrl(voicePath: string): string {
  if (/^https?:\/\//i.test(voicePath)) {
    return voicePath;
  }
  const normalized = voicePath.startsWith("/") ? voicePath : `/${voicePath}`;
  return `${API_BASE_URL}${normalized}`;
}

export async function fetchVoiceAudioObjectUrl(voicePath: string): Promise<string> {
  const cached = voiceAudioObjectUrlCache.get(voicePath);
  if (cached) {
    return cached;
  }

  const inflight = inflightVoiceFetches.get(voicePath);
  if (inflight) {
    return inflight;
  }

  const promise = (async () => {
    const response = await fetch(resolveVoiceAudioUrl(voicePath), {
      method: "GET",
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(`Failed to load voice audio (${response.status})`);
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    voiceAudioObjectUrlCache.set(voicePath, objectUrl);
    return objectUrl;
  })().finally(() => {
    inflightVoiceFetches.delete(voicePath);
  });

  inflightVoiceFetches.set(voicePath, promise);
  return promise;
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
