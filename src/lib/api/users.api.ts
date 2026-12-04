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
