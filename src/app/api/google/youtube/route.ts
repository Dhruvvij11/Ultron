import { NextResponse } from "next/server";
import { fetchYouTubeOverview } from "@/lib/google-apis";
import { attachSessionCookie, getValidGoogleSession } from "@/lib/google-auth";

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
