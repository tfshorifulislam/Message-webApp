import type {
  Message,
  MessageReactionSummary,
  MessageStatus,
  PaginationMeta,
  SendMessageInput,
} from "@/types/chat";
import { API_BASE_URL, ApiError, apiRequest, getCsrfToken } from "./client";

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
  content: string,
  e2ee?: {
    isEncrypted?: boolean;
    encryptionVersion?: number;
    senderDeviceId?: number;
    encryptedEnvelopes?: import("@/types/chat").EncryptedEnvelope[];
  }
): Promise<Message> {
  const response = await apiRequest<DataResponse<Message>>(
    `/messages/${encodeURIComponent(messageId)}`,
    {
      method: "PATCH",
      body: { content, ...e2ee },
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


export function resolveAttachmentUrl(attachmentPath: string): string {
  return resolveVoiceAudioUrl(attachmentPath);
}

export function uploadAttachmentFile(
  conversationId: string,
  input: {
    file: Blob;
    fileName: string;
    mimeType: string;
  },
  onProgress?: (percent: number) => void
): Promise<{
  attachmentToken: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
}> {
  return new Promise((resolve, reject) => {
    const params = new URLSearchParams();
    params.set("fileName", input.fileName || "attachment");

    const url = `${API_BASE_URL}/conversations/${encodeURIComponent(
      conversationId
    )}/attachments/upload?${params.toString()}`;

    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader(
      "Content-Type",
      input.mimeType || input.file.type || "application/octet-stream"
    );
    const csrfToken = getCsrfToken();
    if (csrfToken) {
      xhr.setRequestHeader("x-csrf-token", csrfToken);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0 && onProgress) {
        onProgress(Math.min(95, Math.round((event.loaded / event.total) * 95)));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText) as {
          success?: boolean;
          data?: {
            attachmentToken: string;
            fileName: string;
            mimeType: string;
            byteSize: number;
          };
          message?: string;
          code?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300 && parsed.data?.attachmentToken) {
          onProgress?.(98);
          resolve(parsed.data);
          return;
        }
        reject(
          new ApiError(
            parsed.message || `Upload failed (${xhr.status})`,
            xhr.status,
            parsed.code
          )
        );
      } catch {
        reject(new ApiError(`Upload failed (${xhr.status})`, xhr.status));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError("Network error during file upload", 0));
    };

    xhr.send(input.file);
  });
}

type DirectAttachmentAuthResponse = {
  uploadUrl: string;
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  deliveryType: "authenticated";
  uploadToken: string;
  maxBytes: number;
};

/**
 * Uploads attachment ciphertext directly to Cloudinary (`raw/upload`),
 * mirroring the status-video signed-upload pattern (statuses.api.ts):
 * authorize (JSON) → signed FormData XHR to Cloudinary → finalize (JSON),
 * which mints the same attachmentToken the existing sendMessage flow uses.
 * Bypasses the API server (and its platform body-size limit) for the bytes.
 */
export async function uploadAttachmentFileDirect(
  conversationId: string,
  input: {
    file: Blob;
    fileName: string;
    mimeType: string;
  },
  onProgress?: (percent: number) => void
): Promise<{
  attachmentToken: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
}> {
  const authRes = await apiRequest<DataResponse<DirectAttachmentAuthResponse>>(
    `/conversations/${encodeURIComponent(conversationId)}/attachments/authorize`,
    {
      method: "POST",
      body: {
        fileName: input.fileName || "attachment",
        mimeType: input.mimeType || "application/octet-stream",
        byteSize: input.file.size,
      },
    }
  );
  const auth = authRes.data;
  onProgress?.(5);

  const cloudResult = await new Promise<{
    public_id: string;
    secure_url: string;
    bytes: number;
  }>((resolve, reject) => {
    const form = new FormData();
    // Extensionless filename for raw assets (see cloudinary.service.ts).
    form.append("file", input.file, auth.publicId);
    form.append("api_key", auth.apiKey);
    form.append("timestamp", String(auth.timestamp));
    form.append("signature", auth.signature);
    form.append("folder", auth.folder);
    form.append("public_id", auth.publicId);
    form.append("type", auth.deliveryType);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", auth.uploadUrl, true);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0 && onProgress) {
        onProgress(
          Math.min(92, Math.max(5, Math.round((event.loaded / event.total) * 92)))
        );
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText) as {
          public_id?: string;
          secure_url?: string;
          bytes?: number;
          error?: { message?: string };
        };
        if (
          xhr.status >= 200 &&
          xhr.status < 300 &&
          parsed.public_id &&
          parsed.secure_url
        ) {
          resolve({
            public_id: parsed.public_id,
            secure_url: parsed.secure_url,
            bytes: Number(parsed.bytes ?? input.file.size),
          });
          return;
        }
        reject(
          new ApiError(
            parsed.error?.message ||
              `Cloudinary attachment upload failed (${xhr.status})`,
            xhr.status
          )
        );
      } catch {
        reject(
          new ApiError(`Cloudinary attachment upload failed (${xhr.status})`, xhr.status)
        );
      }
    };

    xhr.onerror = () => {
      reject(new ApiError("Network error during attachment upload", 0));
    };

    xhr.send(form);
  });

  onProgress?.(95);
  const finalizeRes = await apiRequest<
    DataResponse<{
      attachmentToken: string;
      fileName: string;
      mimeType: string;
      byteSize: number;
    }>
  >(`/conversations/${encodeURIComponent(conversationId)}/attachments/finalize`, {
    method: "POST",
    body: {
      uploadToken: auth.uploadToken,
      publicId: cloudResult.public_id,
      secureUrl: cloudResult.secure_url,
      bytes: cloudResult.bytes,
      fileName: input.fileName || "attachment",
      mimeType: input.mimeType || "application/octet-stream",
    },
  });
  onProgress?.(98);

  return finalizeRes.data;
}

export function sendAttachmentMessage(
  conversationId: string,
  input: {
    file: Blob;
    fileName: string;
    mimeType: string;
    replyToId?: string;
  },
  onProgress?: (percent: number) => void
): Promise<Message> {
  return new Promise((resolve, reject) => {
    const params = new URLSearchParams();
    params.set("fileName", input.fileName || "attachment");
    if (input.replyToId) {
      params.set("replyToId", input.replyToId);
    }

    const url = `${API_BASE_URL}/conversations/${encodeURIComponent(
      conversationId
    )}/attachments?${params.toString()}`;

    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader(
      "Content-Type",
      input.mimeType || input.file.type || "application/octet-stream"
    );
    const csrfToken = getCsrfToken();
    if (csrfToken) {
      xhr.setRequestHeader("x-csrf-token", csrfToken);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0 && onProgress) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText) as {
          success?: boolean;
          data?: Message;
          message?: string;
          code?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300 && parsed.data) {
          onProgress?.(100);
          resolve(parsed.data);
          return;
        }
        reject(
          new ApiError(
            parsed.message || `Upload failed (${xhr.status})`,
            xhr.status,
            parsed.code
          )
        );
      } catch {
        reject(new ApiError(`Upload failed (${xhr.status})`, xhr.status));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError("Network error during file upload", 0));
    };

    xhr.send(input.file);
  });
}

export async function toggleMessageReaction(
  messageId: string,
  emoji: string
): Promise<{
  messageId: string;
  conversationId: string;
  reactions: MessageReactionSummary[];
}> {
  const response = await apiRequest<
    DataResponse<{
      messageId: string;
      conversationId: string;
      reactions: MessageReactionSummary[];
    }>
  >(`/messages/${encodeURIComponent(messageId)}/reactions`, {
    method: "POST",
    body: { emoji },
  });
  return response.data;
}

export async function pinMessage(
  messageId: string,
  pinned: boolean
): Promise<{
  messageId: string;
  conversationId: string;
  isPinned: boolean;
  pinnedBy: string | null;
  pinnedAt: string | null;
}> {
  const response = await apiRequest<
    DataResponse<{
      messageId: string;
      conversationId: string;
      isPinned: boolean;
      pinnedBy: string | null;
      pinnedAt: string | null;
    }>
  >(`/messages/${encodeURIComponent(messageId)}/pin`, {
    method: "PATCH",
    body: { pinned },
  });
  return response.data;
}

export async function starMessage(
  messageId: string
): Promise<{ messageId: string; isStarred: boolean }> {
  const response = await apiRequest<
    DataResponse<{ messageId: string; isStarred: boolean }>
  >(`/messages/${encodeURIComponent(messageId)}/star`, {
    method: "POST",
  });
  return response.data;
}

export async function unstarMessage(
  messageId: string
): Promise<{ messageId: string; isStarred: boolean }> {
  const response = await apiRequest<
    DataResponse<{ messageId: string; isStarred: boolean }>
  >(`/messages/${encodeURIComponent(messageId)}/star`, {
    method: "DELETE",
  });
  return response.data;
}

export async function getStarredMessages(): Promise<Message[]> {
  const response = await apiRequest<DataResponse<Message[]>>("/messages/starred", {
    method: "GET",
  });
  return response.data;
}

export async function forwardMessage(
  messageId: string,
  conversationIds: string[]
): Promise<Message[]> {
  const response = await apiRequest<DataResponse<Message[]>>(
    `/messages/${encodeURIComponent(messageId)}/forward`,
    {
      method: "POST",
      body: { conversationIds },
    }
  );
  return response.data;
}
