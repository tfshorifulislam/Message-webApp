"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ApiError, getCurrentAuthUser, logout as apiLogout } from "@/lib/api";
import type { AuthUser } from "@/types/chat";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  error: string | null;
  refreshAuth: () => Promise<void>;
  setUser: (user: AuthUser | null) => void;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);

  const verifySession = useCallback(async () => {
    if (inFlightRef.current) {
      return inFlightRef.current;
    }

    const promise = (async () => {
      try {
        const { user: authUser } = await getCurrentAuthUser();
        setUserState(authUser);
        setStatus("authenticated");
        setError(null);
      } catch (err) {
        setUserState(null);
        setStatus("unauthenticated");
        if (err instanceof ApiError && err.status === 401) {
          setError(null);
        } else {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to verify authentication"
          );
        }
      } finally {
        inFlightRef.current = null;
      }
    })();

    inFlightRef.current = promise;
    return promise;
  }, []);

  useEffect(() => {
    void verifySession();
  }, [verifySession]);

  const setUser = useCallback((nextUser: AuthUser | null) => {
    setUserState(nextUser);
    setStatus(nextUser ? "authenticated" : "unauthenticated");
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } finally {
      setUserState(null);
      setStatus("unauthenticated");
      setError(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        status,
        user,
        error,
        refreshAuth: verifySession,
        setUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
