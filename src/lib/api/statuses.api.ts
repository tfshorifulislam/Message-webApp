import {
  API_BASE_URL,
  ApiError,
  apiRequest,
  getCsrfToken,
} from "./client";
import type {
  PaginatedStatuses,
  StatusItem,
  VideoStatusQuota,
} from "@/types/chat";

type DataResponse<T> = {
  success: boolean;
  data: T;
};

type PaginatedStatusesResponse = {
  success: boolean;
  data: StatusItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

export function resolveStatusImageUrl(imageUrl: string): string {
  if (/^https?:\/\//i.test(imageUrl)) {
    return imageUrl;
  }
  const normalized = imageUrl.startsWith("/") ? imageUrl : `/${imageUrl}`;
  return `${API_BASE_URL}${normalized}`;
}

export async function getPublicStatuses(params?: {
  page?: number;
  limit?: number;
  userId?: string;
  excludeMine?: boolean;
}): Promise<PaginatedStatuses> {
  const response = await apiRequest<PaginatedStatusesResponse>("/statuses", {
    query: {
      page: params?.page ?? 1,
      limit: params?.limit ?? 10,
      userId: params?.userId,
      excludeMine: params?.excludeMine ? "true" : undefined,
    },
  });

  return {
    items: response.data,
    pagination: response.pagination,
  };
}

export async function getMyStatuses(): Promise<StatusItem[]> {
  const response = await apiRequest<DataResponse<StatusItem[]>>("/statuses/me");
  return response.data;
}

export async function getStatusById(statusId: string): Promise<StatusItem> {
  const response = await apiRequest<DataResponse<StatusItem>>(
    `/statuses/${encodeURIComponent(statusId)}`
  );
  return response.data;
}

export async function createTextStatus(input: {
  textContent: string;
  backgroundColor?: string;
  musicTrackId?: string;
  musicStartSeconds?: number;
  musicEndSeconds?: number;
}): Promise<StatusItem> {
  const response = await apiRequest<DataResponse<StatusItem>>("/statuses", {
    method: "POST",
    body: input,
  });
  return response.data;
}

export function createImageStatus(
  input: {
    file: File | Blob;
    fileName: string;
    mimeType: string;
    caption?: string;
    musicTrackId?: string;
    musicStartSeconds?: number;
    musicEndSeconds?: number;
  },
  onProgress?: (percent: number) => void
): Promise<StatusItem> {
  return new Promise((resolve, reject) => {
    const params = new URLSearchParams();
    params.set("fileName", input.fileName || "status");
    if (input.caption?.trim()) {
      params.set("caption", input.caption.trim());
    }
    if (input.musicTrackId) {
      params.set("musicTrackId", input.musicTrackId);
      if (typeof input.musicStartSeconds === "number") {
        params.set("musicStartSeconds", String(input.musicStartSeconds));
      }
      if (typeof input.musicEndSeconds === "number") {
        params.set("musicEndSeconds", String(input.musicEndSeconds));
      }
    }

    const url = `${API_BASE_URL}/statuses/image?${params.toString()}`;
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader(
      "Content-Type",
      input.mimeType || input.file.type || "image/jpeg"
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
          data?: StatusItem;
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
            parsed.message || `Status upload failed (${xhr.status})`,
            xhr.status,
            parsed.code
          )
        );
      } catch {
        reject(
          new ApiError(`Status upload failed (${xhr.status})`, xhr.status)
        );
      }
    };

    xhr.onerror = () => {
      reject(new ApiError("Network error during status upload", 0));
    };

    xhr.send(input.file);
  });
}

export async function getVideoStatusQuota(): Promise<VideoStatusQuota> {
  const response = await apiRequest<DataResponse<VideoStatusQuota>>(
    "/statuses/video/quota"
  );
  return response.data;
}

type VideoUploadAuthResponse = {
  uploadUrl: string;
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  deliveryType: "upload";
  uploadToken: string;
  quota: VideoStatusQuota;
};

export async function createVideoStatus(
  input: {
    file: File;
    durationSeconds: number;
    width: number;
    height: number;
    caption?: string;
    musicTrackId?: string;
    musicStartSeconds?: number;
    musicEndSeconds?: number;
  },
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<{ status: StatusItem; quota: VideoStatusQuota }> {
  if (signal?.aborted) {
    throw new DOMException("Video upload cancelled", "AbortError");
  }

  const authRes = await apiRequest<DataResponse<VideoUploadAuthResponse>>(
    "/statuses/video/authorize",
    {
      method: "POST",
      signal,
      body: {
        fileName: input.file.name || "status.mp4",
        mimeType: input.file.type || "video/mp4",
        byteSize: input.file.size,
        durationSeconds: input.durationSeconds,
      },
    }
  );
  const auth = authRes.data;
  onProgress?.(5);

  const cloudResult = await new Promise<{
    public_id: string;
    secure_url: string;
    bytes: number;
    duration?: number;
    width?: number;
    height?: number;
  }>((resolve, reject) => {
    const form = new FormData();
    form.append("file", input.file, input.file.name || `${auth.publicId}.mp4`);
    form.append("api_key", auth.apiKey);
    form.append("timestamp", String(auth.timestamp));
    form.append("signature", auth.signature);
    form.append("folder", auth.folder);
    form.append("public_id", auth.publicId);
    form.append("type", auth.deliveryType);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", auth.uploadUrl, true);

    const onAbort = () => {
      xhr.abort();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    const cleanupAbort = () => {
      signal?.removeEventListener("abort", onAbort);
    };

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0 && onProgress) {
        onProgress(
          Math.min(92, Math.max(5, Math.round((event.loaded / event.total) * 92)))
        );
      }
    };

    xhr.onload = () => {
      cleanupAbort();
      try {
        const parsed = JSON.parse(xhr.responseText) as {
          public_id?: string;
          secure_url?: string;
          bytes?: number;
          duration?: number;
          width?: number;
          height?: number;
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
            duration: parsed.duration,
            width: parsed.width,
            height: parsed.height,
          });
          return;
        }
        reject(
          new ApiError(
            parsed.error?.message ||
              `Cloudinary video upload failed (${xhr.status})`,
            xhr.status
          )
        );
      } catch {
        reject(
          new ApiError(
            `Cloudinary video upload failed (${xhr.status})`,
            xhr.status
          )
        );
      }
    };

    xhr.onerror = () => {
      cleanupAbort();
      reject(new ApiError("Network error during video upload", 0));
    };

    xhr.onabort = () => {
      cleanupAbort();
      reject(new DOMException("Video upload cancelled", "AbortError"));
    };

    if (signal?.aborted) {
      cleanupAbort();
      reject(new DOMException("Video upload cancelled", "AbortError"));
      return;
    }

    xhr.send(form);
  });

  if (signal?.aborted) {
    throw new DOMException("Video upload cancelled", "AbortError");
  }

  onProgress?.(95);
  const finalizeRes = await apiRequest<{
    success: boolean;
    data: StatusItem;
    quota: VideoStatusQuota;
  }>("/statuses/video", {
    method: "POST",
    signal,
    body: {
      uploadToken: auth.uploadToken,
      publicId: cloudResult.public_id,
      secureUrl: cloudResult.secure_url,
      bytes: cloudResult.bytes,
      durationSeconds: cloudResult.duration ?? input.durationSeconds,
      width: cloudResult.width ?? input.width,
      height: cloudResult.height ?? input.height,
      mimeType: input.file.type || "video/mp4",
      caption: input.caption?.trim() || undefined,
      musicTrackId: input.musicTrackId,
      musicStartSeconds: input.musicStartSeconds,
      musicEndSeconds: input.musicEndSeconds,
    },
  });
  onProgress?.(100);

  return {
    status: finalizeRes.data,
    quota: finalizeRes.quota,
  };
}

export async function deleteStatus(
  statusId: string
): Promise<{ id: string; deleted: boolean }> {
  const response = await apiRequest<
    DataResponse<{ id: string; deleted: boolean }>
  >(`/statuses/${encodeURIComponent(statusId)}`, {
    method: "DELETE",
  });
  return response.data;
}

export async function shareStatus(
  statusId: string,
  conversationIds: string[]
): Promise<{ status: StatusItem; conversationIds: string[] }> {
  const response = await apiRequest<
    DataResponse<{ status: StatusItem; conversationIds: string[] }>
  >(`/statuses/${encodeURIComponent(statusId)}/share`, {
    method: "POST",
    body: { conversationIds },
  });
  return response.data;
}

export async function toggleStatusReaction(
  statusId: string,
  reacted?: boolean
): Promise<{ statusId: string; reactionCount: number; reactedByMe: boolean }> {
  const response = await apiRequest<
    DataResponse<{
      statusId: string;
      reactionCount: number;
      reactedByMe: boolean;
    }>
  >(`/statuses/${encodeURIComponent(statusId)}/reaction`, {
    method: "POST",
    body: typeof reacted === "boolean" ? { reacted } : {},
  });
  return response.data;
}
