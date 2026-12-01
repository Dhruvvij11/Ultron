import { NextRequest, NextResponse } from "next/server";
import { postYouTubeCommentReply } from "@/lib/google-apis";
import {
  attachSessionCookie,
  getValidGoogleSession,
  hasScope,
  YOUTUBE_WRITE_SCOPE,
} from "@/lib/google-auth";

export async function POST(request: NextRequest) {
  const { session, refreshed } = await getValidGoogleSession();
  if (!session) {
    return NextResponse.json(
      { error: "Google account not connected", code: "NOT_CONNECTED" },
      { status: 401 }
    );
  }

  if (!hasScope(session, YOUTUBE_WRITE_SCOPE)) {
    return NextResponse.json(
      {
        error:
          "YouTube comment posting requires explicit YouTube write permission.",
        needsScope: "youtube_write",
      },
      { status: 403 }
    );
  }

  let body: { commentId?: string; replyText?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const commentId = body.commentId?.trim();
  const replyText = body.replyText?.trim();
  if (!commentId || !replyText) {
    return NextResponse.json(
      { error: "commentId and replyText are required" },
      { status: 400 }
    );
  }

  try {
    const posted = await postYouTubeCommentReply(
      session.accessToken,
      commentId,
      replyText
    );
    const response = NextResponse.json({ posted });
    if (refreshed) attachSessionCookie(response, session);
    return response;
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to post YouTube reply",
      },
      { status: 500 }
    );
  }
}
