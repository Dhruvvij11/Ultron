import { NextRequest, NextResponse } from "next/server";
import { generateGroundedMorningBrief } from "@/lib/gemini";
import {
  fetchTodayCalendarEvents,
  fetchYouTubeOverview,
} from "@/lib/google-apis";
import { attachSessionCookie, getValidGoogleSession } from "@/lib/google-auth";
import type {
  CalendarEventItem,
  MemoryItem,
  MorningBriefResult,
  YouTubeOverviewData,
} from "@/lib/types";

export async function POST(request: NextRequest) {
  let body: {
    watchlist?: string[];
    memories?: MemoryItem[];
    timeZone?: string;
    localNowIso?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const timeZone = body.timeZone || "Asia/Kolkata";
  const localNowIso = body.localNowIso || new Date().toISOString();
  const memories = Array.isArray(body.memories) ? body.memories.slice(0, 20) : [];
  const watchlist =
    Array.isArray(body.watchlist) && body.watchlist.length > 0
      ? body.watchlist.slice(0, 12)
      : ["RELIANCE.NS", "TCS.NS", "NVDA", "AAPL"];

  const { session, refreshed } = await getValidGoogleSession();

  let calendarEvents: CalendarEventItem[] = [];
  let youtube: YouTubeOverviewData | null = null;

  if (session) {
    const [calRes, ytRes] = await Promise.allSettled([
      fetchTodayCalendarEvents(session.accessToken, timeZone),
      fetchYouTubeOverview(session.accessToken),
    ]);
    if (calRes.status === "fulfilled") calendarEvents = calRes.value;
    if (ytRes.status === "fulfilled") youtube = ytRes.value;
  }

  try {
    const brief = await generateGroundedMorningBrief({
      watchlist,
      calendarEvents,
      youtube,
      googleConnected: Boolean(session),
      memories,
      timeZone,
      localNowIso,
    });

    const payload: MorningBriefResult = {
      generatedAt: new Date().toISOString(),
      disclaimer: "General info, not investment advice",
      spokenSummary: brief.spokenSummary,
      calendarSummary: brief.calendarSummary,
      youtubeSummary: brief.youtubeSummary,
      marketBrief: brief.marketBrief,
      watchlistUsed: watchlist,
      sources: brief.sources,
    };

    const response = NextResponse.json(payload);
    if (refreshed && session) attachSessionCookie(response, session);
    return response;
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Morning Brief generation failed";
    return NextResponse.json(
      { error: msg },
      { status: msg === "MISSING_GEMINI_API_KEY" ? 503 : 500 }
    );
  }
}
