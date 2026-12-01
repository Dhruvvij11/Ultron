import { NextRequest, NextResponse } from "next/server";
import { summarizeMeetingTranscript } from "@/lib/gemini";
import type { MemoryItem } from "@/lib/types";

export async function POST(request: NextRequest) {
  let body: {
    transcript?: string;
    memories?: MemoryItem[];
    titleHint?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const transcript = body.transcript?.trim();
  if (!transcript || transcript.length < 10) {
    return NextResponse.json(
      { error: "Meeting transcript is too short to summarize." },
      { status: 400 }
    );
  }

  try {
    const result = await summarizeMeetingTranscript({
      transcript,
      memories: Array.isArray(body.memories) ? body.memories.slice(0, 20) : [],
      titleHint: body.titleHint,
    });
    return NextResponse.json(result);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Meeting summarization failed";
    return NextResponse.json(
      { error: msg },
      { status: msg === "MISSING_GEMINI_API_KEY" ? 503 : 500 }
    );
  }
}
