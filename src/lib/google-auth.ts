import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "./env";
import {
  decryptSession,
  encryptSession,
  type GoogleSessionData,
} from "./session-crypto";
import type { GoogleAuthStatus } from "./types";

export type { GoogleSessionData };
export { decryptSession, encryptSession };

export const GOOGLE_SESSION_COOKIE = "ultron_google_session";
export const GOOGLE_STATE_COOKIE = "ultron_oauth_state";

export const YOUTUBE_READ_SCOPE =
  "https://www.googleapis.com/auth/youtube.readonly";
export const CALENDAR_READ_SCOPE =
  "https://www.googleapis.com/auth/calendar.events.readonly";

export const READONLY_SCOPES = [
  "openid",
  "email",
  "profile",
  YOUTUBE_READ_SCOPE,
  CALENDAR_READ_SCOPE,
] as const;

export const CALENDAR_WRITE_SCOPE =
  "https://www.googleapis.com/auth/calendar.events";
export const YOUTUBE_WRITE_SCOPE =
  "https://www.googleapis.com/auth/youtube.force-ssl";

export type OAuthScopeMode = "readonly" | "calendar_write" | "youtube_write" | "write_all";

function isLocalhostUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url.trim());
}

export function getGoogleRedirectUri(request: NextRequest): string {
  const env = getServerEnv();
  const reqOrigin = request.nextUrl.origin;
  const reqIsLocal = isLocalhostUrl(reqOrigin);

  if (env.googleRedirectUri && (reqIsLocal || !isLocalhostUrl(env.googleRedirectUri))) {
    return env.googleRedirectUri;
  }
  if (env.appUrl && (reqIsLocal || !isLocalhostUrl(env.appUrl))) {
    return `${env.appUrl.replace(/\/+$/, "")}/api/auth/google/callback`;
  }
  return `${reqOrigin}/api/auth/google/callback`;
}

export function getRequestedScopes(mode: OAuthScopeMode): string[] {
  const scopes: string[] = [...READONLY_SCOPES];
  if (mode === "calendar_write" || mode === "write_all") {
    scopes.push(CALENDAR_WRITE_SCOPE);
  }
  if (mode === "youtube_write" || mode === "write_all") {
    scopes.push(YOUTUBE_WRITE_SCOPE);
  }
  return scopes;
}

export function buildCookieOptions(maxAgeSeconds = 60 * 60 * 24 * 30) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export async function readGoogleSession(): Promise<GoogleSessionData | null> {
  const env = getServerEnv();
  if (!env.sessionSecret) return null;
  const cookieStore = await cookies();
  const raw = cookieStore.get(GOOGLE_SESSION_COOKIE)?.value;
  if (!raw) return null;
  return decryptSession(raw, env.sessionSecret);
}

export async function getValidGoogleSession(): Promise<{
  session: GoogleSessionData | null;
  refreshed: boolean;
}> {
  const env = getServerEnv();
  const session = await readGoogleSession();
  if (!session) return { session: null, refreshed: false };

  // Still valid for at least 60 seconds
  if (session.expiresAt > Date.now() + 60_000) {
    return { session, refreshed: false };
  }

  if (!session.refreshToken || !env.googleClientId || !env.googleClientSecret) {
    return { session: null, refreshed: false };
  }

  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.googleClientId,
        client_secret: env.googleClientSecret,
        refresh_token: session.refreshToken,
        grant_type: "refresh_token",
      }),
    });
    if (!res.ok) {
      return { session: null, refreshed: false };
    }
    const data = (await res.json()) as {
      access_token: string;
      expires_in?: number;
      scope?: string;
    };
    const updated: GoogleSessionData = {
      ...session,
      accessToken: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
      scopes: data.scope ? data.scope.split(" ") : session.scopes,
    };
    return { session: updated, refreshed: true };
  } catch {
    return { session: null, refreshed: false };
  }
}

export function attachSessionCookie(
  response: NextResponse,
  session: GoogleSessionData
): void {
  const env = getServerEnv();
  if (!env.sessionSecret) return;
  const sealed = encryptSession(session, env.sessionSecret);
  response.cookies.set(GOOGLE_SESSION_COOKIE, sealed, buildCookieOptions());
}

export function hasScope(session: GoogleSessionData | null, scope: string): boolean {
  if (!session) return false;
  return session.scopes.includes(scope);
}

export function toGoogleAuthStatus(
  session: GoogleSessionData | null
): GoogleAuthStatus {
  const env = getServerEnv();
  const configured = Boolean(
    env.googleClientId && env.googleClientSecret && env.sessionSecret
  );
  const scopes = session?.scopes || [];
  return {
    configured,
    connected: Boolean(session),
    email: session?.email,
    name: session?.name,
    scopes,
    hasCalendarRead:
      scopes.includes(CALENDAR_READ_SCOPE) ||
      scopes.includes("https://www.googleapis.com/auth/calendar.readonly") ||
      scopes.includes(CALENDAR_WRITE_SCOPE),
    hasCalendarWrite: scopes.includes(CALENDAR_WRITE_SCOPE),
    hasYouTubeRead:
      scopes.includes(YOUTUBE_READ_SCOPE) ||
      scopes.includes(YOUTUBE_WRITE_SCOPE),
    hasYouTubeWrite: scopes.includes(YOUTUBE_WRITE_SCOPE),
  };
}
