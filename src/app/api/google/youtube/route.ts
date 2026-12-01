import { NextResponse } from "next/server";
import { fetchYouTubeOverview, GoogleApiError } from "@/lib/google-apis";
import {
  attachSessionCookie,
  getValidGoogleSession,
  GOOGLE_SESSION_COOKIE,
} from "@/lib/google-auth";

export async function GET() {
  const { session, refreshed } = await getValidGoogleSession();
  if (!session) {
    return NextResponse.json(
      { error: "Google account not connected", code: "NOT_CONNECTED" },
      { status: 401 }
    );
  }

  try {
    const overview = await fetchYouTubeOverview(session.accessToken);
    const response = NextResponse.json(overview);
    if (refreshed) attachSessionCookie(response, session);
    return response;
  } catch (err) {
    if (err instanceof GoogleApiError && err.status === 401) {
      const response = NextResponse.json(
        {
          error: "Google session expired or revoked. Please reconnect Google.",
          code: "TOKEN_REVOKED",
        },
        { status: 401 }
      );
      response.cookies.delete(GOOGLE_SESSION_COOKIE);
      return response;
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to fetch YouTube data",
      },
      { status: 500 }
    );
  }
}
