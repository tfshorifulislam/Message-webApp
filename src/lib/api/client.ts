const RAW_API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export const API_BASE_URL = RAW_API_URL.replace(/\/+$/, "");

const CSRF_COOKIE_NAME = "callink_csrf";
const STATE_CHANGING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

let cachedCsrfToken: string | null = null;

export function setCsrfToken(token: string | null): void {
  cachedCsrfToken = token;
}

function getCookieValue(name: string): string | null {
  if (typeof document === "undefined") {
    return null;
  }

  const prefix = `${name}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }

  return null;
}

export function getCsrfToken(): string | null {
  return getCookieValue(CSRF_COOKIE_NAME) || cachedCsrfToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type RequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
};

function buildUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const rawUrl = `${API_BASE_URL}${normalizedPath}`;
  const url =
    rawUrl.startsWith("http://") || rawUrl.startsWith("https://")
      ? new URL(rawUrl)
      : new URL(
          rawUrl,
          typeof window !== "undefined"
            ? window.location.origin
            : "http://localhost:3000"
        );

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return url.toString();
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { body, query, headers: customHeaders, method = "GET", ...rest } = options;
  const upperMethod = method.toUpperCase();

  const headers = new Headers(customHeaders);
  let requestBody: BodyInit | undefined;

  if (body !== undefined) {
    if (body instanceof FormData) {
      requestBody = body;
    } else if (body instanceof Blob) {
      if (!headers.has("Content-Type")) {
        headers.set("Content-Type", body.type || "application/octet-stream");
      }
      requestBody = body;
    } else if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
      if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "application/octet-stream");
      }
      requestBody = body as BodyInit;
    } else {
      if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
      requestBody = JSON.stringify(body);
    }
  }

  if (STATE_CHANGING_METHODS.has(upperMethod) && !headers.has("x-csrf-token")) {
    const csrfToken = getCsrfToken();
    if (csrfToken) {
      headers.set("x-csrf-token", csrfToken);
    }
  }

  const response = await fetch(buildUrl(path, query), {
    ...rest,
    method: upperMethod,
    headers,
    body: requestBody,
    credentials: "include",
  });

  if (response.status === 204 || response.headers.get("content-length") === "0") {
    if (!response.ok) {
      throw new ApiError(
        response.statusText || "Request failed",
        response.status
      );
    }
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    if (isJson && payload && typeof payload === "object") {
      const errorObj = (payload as { error?: { message?: string; code?: string; details?: unknown }; message?: string });
      const message =
        errorObj.error?.message ||
        errorObj.message ||
        response.statusText ||
        "Request failed";
      throw new ApiError(
        message,
        response.status,
        errorObj.error?.code,
        errorObj.error?.details
      );
    }

    throw new ApiError(
      typeof payload === "string" && payload ? payload : response.statusText || "Request failed",
      response.status
    );
  }

  return payload as T;
}
