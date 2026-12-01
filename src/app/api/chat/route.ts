import { NextRequest, NextResponse } from "next/server";
import {
  fetchRealtimeWebContext,
  generateYouTubeIdeasAndReplies,
  runUltronChat,
} from "@/lib/gemini";
import { isRealtimeWebQuery } from "@/lib/live-search";
import {
  createCalendarEvent,
  fetchTodayCalendarEvents,
  fetchYouTubeOverview,
  searchYouTubeVideo,
} from "@/lib/google-apis";
import {
  attachSessionCookie,
  CALENDAR_WRITE_SCOPE,
  getValidGoogleSession,
  hasScope,
} from "@/lib/google-auth";
import type {
  DraftCalendarEvent,
  DraftYouTubeReply,
  MemoryItem,
  PlayMediaAction,
} from "@/lib/types";

interface ChatRequestBody {
  message?: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  memories?: MemoryItem[];
  timeZone?: string;
  localNowIso?: string;
}

export async function POST(request: NextRequest) {
  let body: ChatRequestBody;
  try {
    body = (await request.json()) as ChatRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const message = body.message?.trim();
  if (!message) {
    return NextResponse.json({ error: "Message is required" }, { status: 400 });
  }

  const timeZone = body.timeZone || "Asia/Kolkata";
  const localNowIso = body.localNowIso || new Date().toISOString();
  const memories = Array.isArray(body.memories) ? body.memories.slice(0, 25) : [];
  const history = Array.isArray(body.history) ? body.history.slice(-12) : [];

  const { session, refreshed } = await getValidGoogleSession();

  try {
    // Pre-fetch live weather/news in 1 pass if the question clearly asks for real-time info
    const preFetchedWebContext = isRealtimeWebQuery(message)
      ? await fetchRealtimeWebContext(message, timeZone)
      : undefined;

    let result = await runUltronChat({
      message,
      history,
      memories,
      timeZone,
      localNowIso,
      googleConnected: Boolean(session),
      liveGoogleContext: preFetchedWebContext,
    });

    let youtubeIdeas:
      | Array<{ title: string; hook: string; angle: string }>
      | undefined;
    let youtubeReplyDrafts: DraftYouTubeReply[] | undefined;
    let mediaAction: PlayMediaAction | undefined;

    // Fulfill live Google read, YouTube playback, or web search intent if requested
    if (result.googleIntent === "play_youtube") {
      const q = (result.searchQuery || message).trim();
      let found: { videoId: string; title: string; channelTitle: string } | null = null;
      if (session) {
        try {
          found = await searchYouTubeVideo(session.accessToken, q);
        } catch {
          found = null;
        }
      }
      if (found) {
        mediaAction = {
          platform: "youtube",
          query: q,
          videoId: found.videoId,
          title: found.title,
          channelTitle: found.channelTitle,
          url: `https://www.youtube.com/watch?v=${found.videoId}`,
        };
        result = {
          ...result,
          reply: `Playing ${found.title}, Boss.`,
          spokenReply: `Playing ${found.title}, Boss.`,
        };
      } else {
        const msg = session
          ? `Ready to open YouTube search for ${q}, Boss.`
          : `Opening YouTube search for ${q}, Boss. Connect Google for instant auto-play right inside Ultron.`;
        mediaAction = {
          platform: "youtube",
          query: q,
          title: q,
          url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
        };
        result = {
          ...result,
          reply: msg,
          spokenReply: msg,
        };
      }
    } else if (result.googleIntent === "web_search" && !preFetchedWebContext) {
      const webCtx = await fetchRealtimeWebContext(
        result.searchQuery || message,
        timeZone
      );
      result = await runUltronChat({
        message,
        history,
        memories,
        timeZone,
        localNowIso,
        googleConnected: Boolean(session),
        liveGoogleContext: webCtx,
      });
    } else if (
      result.googleIntent !== "none" &&
      result.googleIntent !== "web_search"
    ) {
      if (!session) {
        result = {
          ...result,
          reply:
            "Boss, connect your Google account in the HUD first so I can access your live Calendar and YouTube telemetry.",
        };
      } else if (result.googleIntent === "calendar_today") {
        try {
          const events = await fetchTodayCalendarEvents(
            session.accessToken,
            timeZone
          );
          const liveCtx =
            events.length > 0
              ? `Today's Calendar Events:\n${events
                  .map((e) => `- ${e.summary} | Start: ${e.start} | End: ${e.end}`)
                  .join("\n")}`
              : "Today's Calendar has zero scheduled meetings.";

          result = await runUltronChat({
            message,
            history,
            memories,
            timeZone,
            localNowIso,
            googleConnected: true,
            liveGoogleContext: liveCtx,
          });
        } catch (err) {
          result = {
            ...result,
            reply: `Boss, Calendar fetch hit a snag: ${
              err instanceof Error ? err.message : "unknown error"
            }`,
          };
        }
      } else if (
        result.googleIntent === "youtube_overview" ||
        result.googleIntent === "youtube_ideate"
      ) {
        try {
          const overview = await fetchYouTubeOverview(session.accessToken);
          const liveCtx = overview.channel
            ? `YouTube Channel: ${overview.channel.title} | Subscribers: ${
                overview.channel.subscriberCount
              } | Total Views: ${overview.channel.viewCount} | Videos: ${
                overview.channel.videoCount
              }\nLatest Videos:\n${overview.videos
                .map(
                  (v) =>
                    `- ${v.title} (${v.viewCount} views, ${v.commentCount} comments)`
                )
                .join("\n")}\nTop Comments:\n${overview.comments
                .slice(0, 5)
                .map((c) => `- ${c.authorName}: ${c.text}`)
                .join("\n")}`
            : "No YouTube channel found on this Google account.";

          if (result.googleIntent === "youtube_ideate" && overview.channel) {
            const generated = await generateYouTubeIdeasAndReplies({
              overview,
              memories,
            });
            youtubeIdeas = generated.ideas;
            youtubeReplyDrafts = generated.replyDrafts.map((d) => ({
              ...d,
              status: "pending",
            }));
          }

          result = await runUltronChat({
            message,
            history,
            memories,
            timeZone,
            localNowIso,
            googleConnected: true,
            liveGoogleContext: liveCtx,
          });
        } catch (err) {
          result = {
            ...result,
            reply: `Boss, YouTube telemetry hit a snag: ${
              err instanceof Error ? err.message : "unknown error"
            }`,
          };
        }
      }
    }

    // Handle Calendar event creation intent
    let calendarDraft: DraftCalendarEvent | undefined;
    if (result.calendarAction?.shouldCreate && result.calendarAction.startIso) {
      const action = result.calendarAction;
      if (!session) {
        calendarDraft = {
          title: action.title,
          startIso: action.startIso,
          endIso: action.endIso,
          description: action.description,
          status: "needs_scope",
          errorMessage: "Connect Google account to schedule this event.",
        };
      } else if (!hasScope(session, CALENDAR_WRITE_SCOPE)) {
        calendarDraft = {
          title: action.title,
          startIso: action.startIso,
          endIso: action.endIso,
          description: action.description,
          status: "needs_scope",
          errorMessage:
            "Read-only Google sign-in active. Grant Calendar write permission to create this event.",
        };
      } else {
        try {
          const created = await createCalendarEvent(session.accessToken, {
            title: action.title,
            startIso: action.startIso,
            endIso: action.endIso,
            description: action.description,
            timeZone,
          });
          calendarDraft = {
            title: created.summary || action.title,
            startIso: action.startIso,
            endIso: action.endIso,
            description: action.description,
            status: "created",
            eventLink: created.htmlLink,
          };
        } catch (err) {
          calendarDraft = {
            title: action.title,
            startIso: action.startIso,
            endIso: action.endIso,
            description: action.description,
            status: "error",
            errorMessage:
              err instanceof Error ? err.message : "Failed to create event",
          };
        }
      }
    }

    const response = NextResponse.json({
      reply: result.reply,
      spokenReply: result.spokenReply,
      language: result.language,
      memoryUpdates: result.memoryUpdates,
      calendarDraft,
      mediaAction,
      youtubeIdeas,
      youtubeReplyDrafts,
    });

    if (refreshed && session) {
      attachSessionCookie(response, session);
    }
    return response;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gemini chat failed";
    if (msg === "MISSING_GEMINI_API_KEY") {
      return NextResponse.json(
        {
          error: "GEMINI_API_KEY is not configured in .env.local.",
          code: "MISSING_API_KEY",
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
