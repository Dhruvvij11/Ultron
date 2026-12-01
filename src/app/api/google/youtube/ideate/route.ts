import { NextRequest, NextResponse } from "next/server";
import { generateYouTubeIdeasAndReplies } from "@/lib/gemini";
import { fetchYouTubeOverview } from "@/lib/google-apis";
import { attachSessionCookie, getValidGoogleSession } from "@/lib/google-auth";
import type { MemoryItem } from "@/lib/types";

export async function POST(request: NextRequest) {
  const { session, refreshed } = await getValidGoogleSession();
  if (!session) {
    return NextResponse.json(
      { error: "Google account not connected", code: "NOT_CONNECTED" },
      { status: 401 }
    );
  }

  let memories: MemoryItem[] = [];
  try {
    const body = (await request.json()) as { memories?: MemoryItem[] };
    if (Array.isArray(body.memories)) {
      memories = body.memories.slice(0, 20);
    }
  } catch {
    // optional body
  }

  try {
    const overview = await fetchYouTubeOverview(session.accessToken);
    if (!overview.channel) {
      return NextResponse.json(
        { error: "No YouTube channel found on this Google account." },
        { status: 404 }
      );
    }

    const generated = await generateYouTubeIdeasAndReplies({
      overview,
      memories,
    });

    const response = NextResponse.json({
      ideas: generated.ideas,
      replyDrafts: generated.replyDrafts.map((d) => ({
        ...d,
        status: "pending",
      })),
    });
    if (refreshed) attachSessionCookie(response, session);
    return response;
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to generate YouTube ideas";
    return NextResponse.json(
      { error: msg },
      { status: msg === "MISSING_GEMINI_API_KEY" ? 503 : 500 }
    );
  }
}
