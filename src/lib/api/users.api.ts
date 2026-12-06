import type { AuthUser, PublicUser } from "@/types/chat";
import { apiRequest } from "./client";

type DataResponse<T> = {
  success: boolean;
  data: T;
};

export type UpdateProfileInput = {
  name?: string;
  username?: string;
  bio?: string;
  avatarUrl?: string | null;
};

export async function getMyProfile(): Promise<AuthUser> {
  const response = await apiRequest<DataResponse<AuthUser>>("/users/me", {
    method: "GET",
  });
  return response.data;
}

export async function updateMyProfile(
  input: UpdateProfileInput
): Promise<AuthUser> {
  const response = await apiRequest<DataResponse<AuthUser>>("/users/me", {
    method: "PATCH",
    body: input,
  });
  return response.data;
}

export async function searchUsers(
  query: string,
  limit = 20
): Promise<PublicUser[]> {
  const response = await apiRequest<DataResponse<PublicUser[]>>(
    "/users/search",
    {
      method: "GET",
      query: { q: query, limit },
    }
  );
  return response.data;
}

export async function getContacts(): Promise<PublicUser[]> {
  const response = await apiRequest<DataResponse<PublicUser[]>>(
    "/users/contacts",
    {
      method: "GET",
    }
  );
  return response.data;
}

export async function getUserByUsername(username: string): Promise<PublicUser> {
  const cleaned = username.replace(/^@+/, "").trim();
  const response = await apiRequest<DataResponse<PublicUser>>(
    `/users/${encodeURIComponent(cleaned)}`,
    {
      method: "GET",
    }
  );
  return response.data;
}

export type BlockRelationshipResult = {
  userId: string;
  targetUserId: string;
  relationshipStatus: "pending" | "accepted" | "blocked";
  requestStatus: "pending" | "accepted" | "rejected";
  blockedBy: string | null;
  conversationIds: string[];
};

export async function getBlockedUsers(): Promise<PublicUser[]> {
  const response = await apiRequest<DataResponse<PublicUser[]>>(
    "/users/blocked",
    {
      method: "GET",
    }
  );
  return response.data;
}

export async function blockUser(userId: string): Promise<BlockRelationshipResult> {
  const response = await apiRequest<DataResponse<BlockRelationshipResult>>(
    `/users/${encodeURIComponent(userId)}/block`,
    {
      method: "POST",
    }
  );
  return response.data;
}

export async function unblockUser(userId: string): Promise<BlockRelationshipResult> {
  const response = await apiRequest<DataResponse<BlockRelationshipResult>>(
    `/users/${encodeURIComponent(userId)}/block`,
    {
      method: "DELETE",
    }
  );
  return response.data;
}


export async function updateMySettings(
  settings: Partial<import("@/types/chat").UserPrivacySettings>
): Promise<import("@/types/chat").UserPrivacySettings> {
  const response = await apiRequest<
    DataResponse<import("@/types/chat").UserPrivacySettings>
  >("/users/me/settings", {
    method: "PATCH",
    body: settings,
  });
  return response.data;
}

export async function reportUser(
  userId: string,
  input: { reason: string; details?: string; conversationId?: string }
): Promise<{ id: string; createdAt: string }> {
  const response = await apiRequest<
    DataResponse<{ id: string; createdAt: string }>
  >(`/users/${encodeURIComponent(userId)}/report`, {
    method: "POST",
    body: input,
  });
  return response.data;
}
