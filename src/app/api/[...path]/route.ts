import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const DEFAULT_BACKEND_ORIGIN = "https://callink-server.vercel.app";

function getBackendOrigin(): string {
  return (process.env.BACKEND_ORIGIN || DEFAULT_BACKEND_ORIGIN).replace(
    /\/+$/,
    ""
  );
}

function getCookieNames(cookieHeader: string | null): string[] {
  if (!cookieHeader) return [];
  return cookieHeader
    .split(";")
    .map((part) => part.split("=")[0]?.trim())
    .filter((name): name is string => Boolean(name));
}

function getSetCookieNames(setCookies: string[]): string[] {
  return setCookies
    .map((cookie) => cookie.split("=")[0]?.trim())
    .filter((name): name is string => Boolean(name));
}

async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const { path } = await context.params;
  const joinedPath = path.join("/");
  const requestId = crypto.randomUUID().slice(0, 8);
  const backendOrigin = getBackendOrigin();
  const targetUrl = `${backendOrigin}/api/${joinedPath}${req.nextUrl.search}`;

  const forwardHeaders = new Headers();
  const passthroughHeaders = [
    "cookie",
    "content-type",
    "authorization",
    "x-csrf-token",
    "origin",
    "accept",
    "range",
    "if-range",
    "user-agent",
    "x-forwarded-for",
  ];

  for (const name of passthroughHeaders) {
    const value = req.headers.get(name);
    if (value) {
      forwardHeaders.set(name, value);
    }
  }

  const isAuthDiagnosticPath =
    joinedPath === "auth/google" ||
    joinedPath === "auth/google/callback" ||
    joinedPath === "auth/me";

  if (isAuthDiagnosticPath) {
    const cookieNames = getCookieNames(req.headers.get("cookie"));
    console.info("[OAuth Proxy] Request", {
      requestId,
      path: `/api/${joinedPath}`,
      method: req.method,
      backendHost: new URL(backendOrigin).hostname,
      hasStateQuery: req.nextUrl.searchParams.has("state"),
      hasCodeQuery: req.nextUrl.searchParams.has("code"),
      hasStateCookie: cookieNames.includes("callink_oauth_state"),
      hasAuthCookie: cookieNames.includes("callink_token"),
      cookieNames,
    });
  }

  const method = req.method.toUpperCase();
  const body =
    method === "GET" || method === "HEAD" ? undefined : await req.arrayBuffer();

  const backendRes = await fetch(targetUrl, {
    method,
    headers: forwardHeaders,
    body,
    redirect: "manual",
    cache: "no-store",
  });

  const responseHeaders = new Headers();
  backendRes.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (
      lower === "set-cookie" ||
      lower === "content-encoding" ||
      lower === "content-length" ||
      lower === "transfer-encoding"
    ) {
      return;
    }
    responseHeaders.set(key, value);
  });

  const setCookies =
    typeof backendRes.headers.getSetCookie === "function"
      ? backendRes.headers.getSetCookie()
      : [];

  for (const cookie of setCookies) {
    responseHeaders.append("set-cookie", cookie);
  }

  if (isAuthDiagnosticPath) {
    const location = backendRes.headers.get("location");
    let locationHost: string | null = null;
    if (location) {
      try {
        locationHost = new URL(location, req.nextUrl.origin).hostname;
      } catch {
        locationHost = null;
      }
    }

    console.info("[OAuth Proxy] Response", {
      requestId,
      path: `/api/${joinedPath}`,
      status: backendRes.status,
      setCookieCount: setCookies.length,
      setCookieNames: getSetCookieNames(setCookies),
      locationHost,
    });
  }

  const responseBody =
    backendRes.status === 204 || backendRes.status === 304
      ? null
      : await backendRes.arrayBuffer();

  return new NextResponse(responseBody, {
    status: backendRes.status,
    headers: responseHeaders,
  });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}

export async function OPTIONS(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(req, context);
}
