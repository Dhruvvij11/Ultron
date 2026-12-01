import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "@/lib/env";
import {
  buildCookieOptions,
  getGoogleRedirectUri,
  getRequestedScopes,
  GOOGLE_STATE_COOKIE,
  type OAuthScopeMode,
} from "@/lib/google-auth";

export async function GET(request: NextRequest) {
  const env = getServerEnv();
  if (!env.googleClientId || !env.googleClientSecret || !env.sessionSecret) {
    const url = new URL("/", request.nextUrl.origin);
    url.searchParams.set(
      "auth_error",
      "Google OAuth requires GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and SESSION_SECRET in .env.local."
    );
    return NextResponse.redirect(url);
  }

  const modeParam = request.nextUrl.searchParams.get("mode") || "readonly";
  const allowedModes: OAuthScopeMode[] = [
    "readonly",
    "calendar_write",
    "youtube_write",
    "write_all",
  ];
  const mode: OAuthScopeMode = allowedModes.includes(
    modeParam as OAuthScopeMode
  )
    ? (modeParam as OAuthScopeMode)
    : "readonly";

  const scopes = getRequestedScopes(mode);
  const state = crypto.randomBytes(24).toString("hex");
  const redirectUri = getGoogleRedirectUri(request);

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", env.googleClientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", scopes.join(" "));
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("include_granted_scopes", "true");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authUrl.toString());
  response.cookies.set(
    GOOGLE_STATE_COOKIE,
    state,
    buildCookieOptions(60 * 10)
  );
  return response;
}
