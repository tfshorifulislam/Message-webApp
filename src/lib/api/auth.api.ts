import type { AuthUser } from "@/types/chat";
import { API_BASE_URL, apiRequest, setCsrfToken } from "./client";

type AuthMeResponse = {
  success: boolean;
  data: AuthUser;
  csrfToken: string;
};

type LogoutResponse = {
  success: boolean;
  message: string;
};

type SocketTokenResponse = {
  success: boolean;
  data: {
    token: string;
  };
};

export function getGoogleLoginUrl(): string {
  return `${API_BASE_URL}/auth/google`;
}

export function loginWithGoogle(): void {
  if (typeof window !== "undefined") {
    window.location.href = getGoogleLoginUrl();
  }
}

export async function getCurrentAuthUser(): Promise<{
  user: AuthUser;
  csrfToken: string;
}> {
  const response = await apiRequest<AuthMeResponse>("/auth/me", {
    method: "GET",
    cache: "no-store",
  });

  if (response.csrfToken) {
    setCsrfToken(response.csrfToken);
  }

  return {
    user: response.data,
    csrfToken: response.csrfToken,
  };
}

export async function getSocketAuthToken(): Promise<string> {
  const response = await apiRequest<SocketTokenResponse>("/auth/socket-token", {
    method: "GET",
    cache: "no-store",
  });
  return response.data.token;
}

export async function logout(): Promise<void> {
  try {
    await apiRequest<LogoutResponse>("/auth/logout", {
      method: "POST",
    });
  } finally {
    setCsrfToken(null);
  }
}
