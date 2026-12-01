import { NextRequest, NextResponse } from "next/server";
import { getServerEnv } from "@/lib/env";
import {
  attachSessionCookie,
  getGoogleRedirectUri,
  GOOGLE_STATE_COOKIE,
  readGoogleSession,
  type GoogleSessionData,
} from "@/lib/google-auth";

export async function GET(request: NextRequest) {
  const env = getServerEnv();
  const homeUrl = new URL("/", request.nextUrl.origin);

  const error = request.nextUrl.searchParams.get("error");
  if (error) {
    homeUrl.searchParams.set("auth_error", `Google OAuth denied: ${error}`);
    return NextResponse.redirect(homeUrl);
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const expectedState = request.cookies.get(GOOGLE_STATE_COOKIE)?.value;

  if (!code || !state || !expectedState || state !== expectedState) {
    homeUrl.searchParams.set(
      "auth_error",
      "Invalid or expired OAuth state. Please try connecting again."
    );
    return NextResponse.redirect(homeUrl);
  }

  if (!env.googleClientId || !env.googleClientSecret || !env.sessionSecret) {
    homeUrl.searchParams.set(
      "auth_error",
      "Missing Google OAuth server configuration."
    );
    return NextResponse.redirect(homeUrl);
  }

  try {
    const redirectUri = getGoogleRedirectUri(request);
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.googleClientId,
        client_secret: env.googleClientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text();
      homeUrl.searchParams.set(
        "auth_error",
        `Token exchange failed: ${errBody.slice(0, 140)}`
      );
      return NextResponse.redirect(homeUrl);
    }

    const tokenData = (await tokenRes.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };

    // Preserve previous refresh_token if Google omits it during incremental scope upgrade
    const existingSession = await readGoogleSession();
    let email = existingSession?.email;
    let name = existingSession?.name;

    try {
      const profileRes = await fetch(
        "https://www.googleapis.com/oauth2/v2/userinfo",
        {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        }
      );
      if (profileRes.ok) {
        const profile = (await profileRes.json()) as {
          email?: string;
          name?: string;
        };
        email = profile.email || email;
        name = profile.name || name;
      }
    } catch {
      // Optional userinfo failure shouldn't block OAuth
    }

    const mergedScopes = Array.from(
      new Set([
        ...(existingSession?.scopes || []),
        ...(tokenData.scope ? tokenData.scope.split(" ") : []),
      ])
    );

    const session: GoogleSessionData = {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || existingSession?.refreshToken,
      expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
      scopes: mergedScopes,
      email,
      name,
    };

    homeUrl.searchParams.set("auth_connected", "1");
    const response = NextResponse.redirect(homeUrl);
    attachSessionCookie(response, session);
    response.cookies.delete(GOOGLE_STATE_COOKIE);
    return response;
  } catch (err) {
    homeUrl.searchParams.set(
      "auth_error",
      err instanceof Error ? err.message : "OAuth callback failed"
    );
    return NextResponse.redirect(homeUrl);
  }
}
