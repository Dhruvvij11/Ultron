import { NextRequest, NextResponse } from "next/server";
import {
  createCalendarEvent,
  fetchTodayCalendarEvents,
  GoogleApiError,
} from "@/lib/google-apis";
import {
  attachSessionCookie,
  CALENDAR_WRITE_SCOPE,
  getValidGoogleSession,
  GOOGLE_SESSION_COOKIE,
  hasScope,
} from "@/lib/google-auth";

export async function GET(request: NextRequest) {
  const { session, refreshed } = await getValidGoogleSession();
  if (!session) {
    return NextResponse.json(
      { error: "Google account not connected", code: "NOT_CONNECTED" },
      { status: 401 }
    );
  }

  const timeZone =
    request.nextUrl.searchParams.get("tz") || "Asia/Kolkata";

  try {
    const events = await fetchTodayCalendarEvents(
      session.accessToken,
      timeZone
    );
    const response = NextResponse.json({ events });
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
          err instanceof Error ? err.message : "Failed to load calendar events",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { session, refreshed } = await getValidGoogleSession();
  if (!session) {
    return NextResponse.json(
      { error: "Google account not connected", code: "NOT_CONNECTED" },
      { status: 401 }
    );
  }

  if (!hasScope(session, CALENDAR_WRITE_SCOPE)) {
    return NextResponse.json(
      {
        error:
          "Calendar write permission not granted yet. Upgrade Google permissions to create events.",
        needsScope: "calendar_write",
      },
      { status: 403 }
    );
  }

  let body: {
    title?: string;
    startIso?: string;
    endIso?: string;
    description?: string;
    location?: string;
    timeZone?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.title || !body.startIso || !body.endIso) {
    return NextResponse.json(
      { error: "title, startIso, and endIso are required" },
      { status: 400 }
    );
  }

  try {
    const created = await createCalendarEvent(session.accessToken, {
      title: body.title,
      startIso: body.startIso,
      endIso: body.endIso,
      description: body.description,
      location: body.location,
      timeZone: body.timeZone,
    });
    const response = NextResponse.json({ event: created });
    if (refreshed) attachSessionCookie(response, session);
    return response;
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to create event",
      },
      { status: 500 }
    );
  }
}
