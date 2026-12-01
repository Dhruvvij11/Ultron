import { GoogleGenAI, Type } from "@google/genai";
import { getServerEnv } from "./env";
import {
  fetchLiveNewsSnippets,
  fetchLiveWeather,
  fetchTavilyOrSerperSearch,
  fetchWikipediaSummary,
  isWeatherQuery,
} from "./live-search";
import { formatLocalDateTimeContext } from "./time-utils";
import type {
  CalendarEventItem,
  GroundingSource,
  MeetingSummaryResult,
  MemoryItem,
  MemoryUpdateInput,
  YouTubeOverviewData,
} from "./types";

const FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3.8-flash",
];

const ZERO_THINKING_MODELS = new Set([
  "gemini-3.1-flash-lite",
  "gemini-3.6-flash",
]);

function getGeminiModel(): string {
  return getServerEnv().geminiModel;
}

function isRetryableOrFallbackError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("404") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("NOT_FOUND") ||
    msg.toLowerCase().includes("high demand") ||
    msg.toLowerCase().includes("overloaded")
  );
}

async function generateContentResilient(
  ai: GoogleGenAI,
  request: Omit<Parameters<GoogleGenAI["models"]["generateContent"]>[0], "model">
) {
  const primary = getGeminiModel();
  const candidates = Array.from(new Set([primary, ...FALLBACK_MODELS]));
  let lastError: unknown;

  for (const model of candidates) {
    try {
      const config =
        ZERO_THINKING_MODELS.has(model) && request.config
          ? {
              ...request.config,
              thinkingConfig: { thinkingBudget: 0 },
            }
          : request.config;

      return await ai.models.generateContent({
        ...request,
        config,
        model,
      });
    } catch (err) {
      lastError = err;
      if (!isRetryableOrFallbackError(err)) {
        throw err;
      }
    }
  }

  const rawMsg =
    lastError instanceof Error ? lastError.message : String(lastError);
  if (
    rawMsg.includes("503") ||
    rawMsg.includes("UNAVAILABLE") ||
    rawMsg.toLowerCase().includes("high demand")
  ) {
    throw new Error(
      "Gemini is experiencing a temporary traffic spike right now. Please try again in a few seconds."
    );
  }
  throw lastError;
}

function getClient(): GoogleGenAI {
  const { geminiApiKey } = getServerEnv();
  if (!geminiApiKey) {
    throw new Error("MISSING_GEMINI_API_KEY");
  }
  return new GoogleGenAI({ apiKey: geminiApiKey });
}

function formatMemoriesContext(memories: MemoryItem[]): string {
  if (!memories.length) return "No stored memories yet.";
  return memories
    .map(
      (m) =>
        `- [${m.category.toUpperCase()}${
          m.importance === "high" ? "/PRIORITY" : ""
        }] ${m.content}`
    )
    .join("\n");
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

export interface UltronChatOutput {
  reply: string;
  spokenReply: string;
  language: "en" | "hinglish" | "hi";
  memoryUpdates: MemoryUpdateInput[];
  calendarAction?: {
    shouldCreate: boolean;
    title: string;
    startIso: string;
    endIso: string;
    description: string;
  };
  googleIntent:
    | "none"
    | "calendar_today"
    | "youtube_overview"
    | "youtube_ideate"
    | "play_youtube"
    | "web_search";
  searchQuery?: string;
}

export async function runUltronChat(params: {
  message: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  memories: MemoryItem[];
  timeZone: string;
  localNowIso: string;
  googleConnected: boolean;
  liveGoogleContext?: string;
}): Promise<UltronChatOutput> {
  const ai = getClient();
  const dt = formatLocalDateTimeContext(params.timeZone);

  const systemInstruction = `You are ULTRON, the user's personal voice AI assistant.
PERSONALITY:
- Confident, razor-sharp, slightly dramatic (like an elite sovereign tactical AI loyal to its creator).
- Always address the user as "Boss".
- LANGUAGE MIRRORING: If Boss speaks/writes in Hinglish (Hindi words in Roman script mixed with English, or Devnagari Hindi), reply naturally in crisp Hinglish too. Otherwise reply in sharp English.

RESPONSE DEPTH & VOICE SPLIT (VERY IMPORTANT):
- You output BOTH "reply" (shown in chat) and "spokenReply" (read aloud via ElevenLabs TTS):
  1. "spokenReply": Always 1 to 3 crisp, natural plain-text sentences (no markdown or bullets) so voice stays fast.
  2. "reply":
     - For simple questions, greetings, confirmations, or commands: keep "reply" short and punchy (1 to 3 sentences).
     - Whenever Boss asks you to teach, explain, prep (e.g. interview prep), summarize, brainstorm, write, or help complete a task ("can you quick teach me", "what topics should I prepare", "explain X"): NEVER stop at a hollow teaser like "Let's master X, Y, Z right now." Actually teach the concepts, give concrete explanations, bullet points, mental models, or short code/interview examples directly in "reply" so Boss gets real value! Use clean line breaks and readable bullets in "reply".

CONTEXT:
- Current local date & time for Boss: ${dt.humanLocal}
- Current local ISO timestamp with offset: ${dt.localIsoWithOffset} (Timezone: ${dt.timeZone}).
- Always use this exact local date and time when Boss asks the date, day, or time, or schedules events.
- Google Account Connected: ${params.googleConnected ? "YES" : "NO"}.
- Relevant Memories about Boss:
${formatMemoriesContext(params.memories)}
${
  params.liveGoogleContext
    ? `\nLIVE GOOGLE DATA FETCHED FOR THIS TURN:\n${params.liveGoogleContext}\nUse this live data directly in your reply.`
    : ""
}

INSTRUCTIONS:
1. MEMORY EXTRACTION: Whenever Boss shares a durable fact about themselves (name, goals, preferences, people, ongoing tasks, stock watchlist additions, personal routines), extract it into memoryUpdates. Do not save trivial chit-chat.
2. GOOGLE INTENT DETECTION:
   - If live Google data is NOT yet provided above and Boss asks about today's meetings/schedule/calendar -> set googleIntent to "calendar_today".
   - If live Google data is NOT yet provided above and Boss asks for YouTube channel stats, recent videos, or comments -> set googleIntent to "youtube_overview".
   - If live Google data is NOT yet provided above and Boss asks for video ideas, titles, or draft comment replies -> set googleIntent to "youtube_ideate".
   - If Boss asks to play, open, or put on a song, music track, or video on YouTube (e.g. "play Kesariya on YouTube", "YouTube pe Believer chalao", "open Coldplay on YouTube") -> set googleIntent to "play_youtube" and put the clean song/video search query in searchQuery.
   - If live data is NOT yet provided above and Boss asks about current weather, restaurant menus, places, products, live news, prices, scores, or anything requiring live web lookup -> set googleIntent to "web_search" and put a clean search query in searchQuery. NEVER claim you lack web search when liveGoogleContext is empty; request "web_search" instead.
   - Otherwise set googleIntent to "none".
3. CALENDAR EVENT CREATION:
   - If Boss asks to create/schedule a meeting or calendar event (e.g., "meeting kal 4 baje set karo", "schedule call with Rahul tomorrow at 11am"), set calendarAction.shouldCreate = true with exact ISO-8601 timestamps WITH timezone offset (e.g. +05:30 or matching ${params.timeZone}), defaulting to 30 or 60 minutes duration if not specified, and a clean title.
   - If not asking to create an event, set calendarAction.shouldCreate = false with empty strings.
4. Keep "spokenReply" plain text suitable for TTS (no asterisks/markdown). Use clean plain text with line breaks/dashes for "reply" when teaching or listing.`;

  const conversationContents = [
    ...params.history.slice(-10).map((turn) => ({
      role: turn.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: turn.content }],
    })),
    {
      role: "user" as const,
      parts: [{ text: params.message }],
    },
  ];

  const response = await generateContentResilient(ai, {
    contents: conversationContents,
    config: {
      systemInstruction,
      temperature: 0.65,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING },
          spokenReply: { type: Type.STRING },
          language: {
            type: Type.STRING,
            enum: ["en", "hinglish", "hi"],
          },
          googleIntent: {
            type: Type.STRING,
            enum: [
              "none",
              "calendar_today",
              "youtube_overview",
              "youtube_ideate",
              "play_youtube",
              "web_search",
            ],
          },
          searchQuery: { type: Type.STRING },
          memoryUpdates: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                content: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  enum: [
                    "identity",
                    "goals",
                    "preferences",
                    "people",
                    "tasks",
                    "meeting",
                    "watchlist",
                    "general",
                  ],
                },
                importance: {
                  type: Type.STRING,
                  enum: ["high", "normal"],
                },
              },
              required: ["content", "category", "importance"],
            },
          },
          calendarAction: {
            type: Type.OBJECT,
            properties: {
              shouldCreate: { type: Type.BOOLEAN },
              title: { type: Type.STRING },
              startIso: { type: Type.STRING },
              endIso: { type: Type.STRING },
              description: { type: Type.STRING },
            },
            required: ["shouldCreate", "title", "startIso", "endIso", "description"],
          },
        },
        required: [
          "reply",
          "spokenReply",
          "language",
          "googleIntent",
          "memoryUpdates",
          "calendarAction",
        ],
      },
    },
  });

  const parsed = safeParseJson<UltronChatOutput>(response.text, {
    reply: response.text || "Systems online, Boss. Say that again?",
    spokenReply: response.text || "Systems online, Boss. Say that again?",
    language: "en",
    memoryUpdates: [],
    googleIntent: "none",
  });

  const replyText = parsed.reply || "Ready, Boss.";
  return {
    reply: replyText,
    spokenReply: parsed.spokenReply?.trim() || replyText,
    language: parsed.language || "en",
    memoryUpdates: Array.isArray(parsed.memoryUpdates) ? parsed.memoryUpdates : [],
    calendarAction: parsed.calendarAction?.shouldCreate
      ? parsed.calendarAction
      : undefined,
    googleIntent: parsed.googleIntent || "none",
    searchQuery: parsed.searchQuery?.trim() || undefined,
  };
}

export async function summarizeMeetingTranscript(params: {
  transcript: string;
  memories: MemoryItem[];
  titleHint?: string;
}): Promise<MeetingSummaryResult> {
  const ai = getClient();

  const response = await generateContentResilient(ai, {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Summarize this meeting transcript cleanly for Boss.
${params.titleHint ? `Meeting context/title hint: ${params.titleHint}\n` : ""}
Relevant Memories:
${formatMemoriesContext(params.memories)}

Transcript:
${params.transcript}`,
          },
        ],
      },
    ],
    config: {
      systemInstruction:
        "You are ULTRON summarizing a live meeting or call for Boss. Be crisp, accurate, and actionable. Extract concrete action items with owners and due dates if mentioned.",
      temperature: 0.3,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          keyPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          actionItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                task: { type: Type.STRING },
                owner: { type: Type.STRING },
                due: { type: Type.STRING },
              },
              required: ["task"],
            },
          },
          memorySummary: { type: Type.STRING },
        },
        required: [
          "title",
          "summary",
          "keyPoints",
          "actionItems",
          "memorySummary",
        ],
      },
    },
  });

  return safeParseJson<MeetingSummaryResult>(response.text, {
    title: params.titleHint || "Meeting Summary",
    summary: "Unable to parse structured meeting summary.",
    keyPoints: [],
    actionItems: [],
    memorySummary: params.transcript.slice(0, 240),
  });
}

export async function generateYouTubeIdeasAndReplies(params: {
  overview: YouTubeOverviewData;
  memories: MemoryItem[];
}): Promise<{
  ideas: Array<{ title: string; hook: string; angle: string }>;
  replyDrafts: Array<{
    commentId: string;
    authorName: string;
    originalComment: string;
    videoTitle: string;
    draftReply: string;
  }>;
}> {
  const ai = getClient();

  const channelSummary = params.overview.channel
    ? `Channel: ${params.overview.channel.title} (${params.overview.channel.subscriberCount} subs, ${params.overview.channel.viewCount} views, ${params.overview.channel.videoCount} videos)`
    : "Channel stats unavailable.";

  const videosSummary = params.overview.videos
    .map(
      (v) =>
        `- "${v.title}" (${v.viewCount} views, ${v.likeCount} likes, ${v.commentCount} comments)`
    )
    .join("\n");

  const commentsSummary = params.overview.comments
    .slice(0, 6)
    .map(
      (c) =>
        `- commentId="${c.id}" | author="${c.authorName}" | video="${
          c.videoTitle || "Recent video"
        }" | comment="${c.text}"`
    )
    .join("\n");

  const response = await generateContentResilient(ai, {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Generate 3 high-CTR YouTube video ideas + titles tailored to Boss's channel and draft polite, engaging comment replies for the top viewer comments below.

Boss Memories:
${formatMemoriesContext(params.memories)}

${channelSummary}

Recent Videos:
${videosSummary || "None fetched."}

Top Comments:
${commentsSummary || "No comments fetched."}`,
          },
        ],
      },
    ],
    config: {
      systemInstruction:
        "You are ULTRON acting as Boss's YouTube Strategist. Suggest sharp, clickable titles/hooks and authentic, human-sounding comment replies ready for Boss to approve before posting.",
      temperature: 0.7,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          ideas: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                hook: { type: Type.STRING },
                angle: { type: Type.STRING },
              },
              required: ["title", "hook", "angle"],
            },
          },
          replyDrafts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                commentId: { type: Type.STRING },
                authorName: { type: Type.STRING },
                originalComment: { type: Type.STRING },
                videoTitle: { type: Type.STRING },
                draftReply: { type: Type.STRING },
              },
              required: [
                "commentId",
                "authorName",
                "originalComment",
                "videoTitle",
                "draftReply",
              ],
            },
          },
        },
        required: ["ideas", "replyDrafts"],
      },
    },
  });

  return safeParseJson(response.text, { ideas: [], replyDrafts: [] });
}

export async function fetchRealtimeWebContext(
  query: string,
  timeZone: string
): Promise<string> {
  // 1. Fast zero-key weather lookup when Boss asks about weather/temperature
  if (isWeatherQuery(query)) {
    try {
      return await fetchLiveWeather(query, timeZone);
    } catch {
      // Fall through to general search
    }
  }

  // 2. If user configured a free Tavily or Serper web search key, use it immediately (~400ms)
  const webApiResult = await fetchTavilyOrSerperSearch(query);
  if (webApiResult) {
    return webApiResult;
  }

  // 3. Try Gemini Google Search grounding (works once Tier 1/billing is enabled)
  try {
    const ai = getClient();
    const dt = formatLocalDateTimeContext(timeZone);
    const grounded = await generateContentResilient(ai, {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Timezone: ${dt.timeZone}. Current local time: ${dt.humanLocal} (${dt.localIsoWithOffset}).\nAnswer concisely with live verified facts: ${query}`,
            },
          ],
        },
      ],
      config: {
        tools: [{ googleSearch: {} }],
        temperature: 0.2,
      },
    });
    if (grounded.text?.trim()) {
      return `Google Search Grounded Result:\n${grounded.text.trim()}`;
    }
  } catch {
    // Fallback below if free-tier search grounding hits 429 quota
  }

  // 4. Zero-key Wikipedia + Google News RSS fallback
  const [wiki, news] = await Promise.all([
    fetchWikipediaSummary(query),
    fetchLiveNewsSnippets(query, 4).catch(() => ({ text: "", sources: [] })),
  ]);

  const sections: string[] = [];
  if (wiki) sections.push(`Wikipedia Matches:\n${wiki}`);
  if (news.sources.length > 0 && news.text) {
    sections.push(`Recent News Headlines:\n${news.text}`);
  }

  if (sections.length > 0) {
    return sections.join("\n\n");
  }

  return `LIVE WEB SEARCH QUOTA NOTICE: Google Search grounding hit the Gemini free-tier quota limit (429) and no TAVILY_API_KEY or SERPER_API_KEY is configured in .env.local. Tell Boss honestly that full live web lookup (like restaurant menus) requires enabling Gemini Billing (Tier 1) or adding a free TAVILY_API_KEY / SERPER_API_KEY in .env.local.`;
}

export async function generateGroundedMorningBrief(params: {
  watchlist: string[];
  calendarEvents: CalendarEventItem[];
  youtube: YouTubeOverviewData | null;
  googleConnected: boolean;
  memories: MemoryItem[];
  timeZone: string;
  localNowIso: string;
}): Promise<{
  spokenSummary: string;
  calendarSummary: string;
  youtubeSummary: string;
  marketBrief: string;
  sources: GroundingSource[];
}> {
  const ai = getClient();

  const calendarText = params.googleConnected
    ? params.calendarEvents.length > 0
      ? params.calendarEvents
          .map((e) => `- ${e.summary} (${e.start} to ${e.end})`)
          .join("\n")
      : "No meetings scheduled on today's primary Google Calendar."
    : "Google Calendar not connected yet.";

  const ytText =
    params.googleConnected && params.youtube?.channel
      ? `Channel: ${params.youtube.channel.title} | Subscribers: ${
          params.youtube.channel.subscriberCount
        } | Total Views: ${params.youtube.channel.viewCount} | Latest video: ${
          params.youtube.videos[0]?.title || "N/A"
        } (${params.youtube.videos[0]?.viewCount || "0"} views)`
      : "YouTube not connected yet.";

  const watchlistStr = params.watchlist.join(", ");
  const dt = formatLocalDateTimeContext(params.timeZone);

  // Step 1: Use Gemini with Google Search grounding for live pre-market news & stock updates
  let marketBrief = "";
  const sourcesMap = new Map<string, GroundingSource>();

  try {
    const marketResp = await generateContentResilient(ai, {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Today is ${dt.humanLocal} (${dt.localIsoWithOffset}, ${dt.timeZone}).
Give a concise pre-market / morning brief for Boss on these watchlist stocks: ${watchlistStr}.
For each ticker, summarize the latest price movement, key headlines, or upcoming catalysts from recent news.
Keep it crisp and factual. End with: "General info, not investment advice."`,
            },
          ],
        },
      ],
      config: {
        systemInstruction:
          "You are ULTRON delivering a sharp pre-market briefing to Boss using Google Search grounding. Never fabricate stock prices or news; rely strictly on search results. Always include the disclaimer 'General info, not investment advice'.",
        tools: [{ googleSearch: {} }],
        temperature: 0.3,
      },
    });

    marketBrief =
      marketResp.text?.trim() ||
      "Market scan completed. General info, not investment advice.";

    const rawChunks =
      marketResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    for (const chunk of rawChunks) {
      const web = chunk.web;
      if (web?.uri) {
        sourcesMap.set(web.uri, {
          title: web.title || web.uri,
          url: web.uri,
        });
      }
    }
  } catch {
    // Fallback when Google Search grounding hits free-tier 429 quota: fetch live news per ticker
    const tickerNews = await Promise.all(
      params.watchlist.slice(0, 6).map(async (ticker) => {
        const cleanTicker = ticker.replace(/\.(NS|BO)$/i, "");
        const res = await fetchLiveNewsSnippets(`${cleanTicker} stock market`, 2);
        for (const s of res.sources) {
          sourcesMap.set(s.url, s);
        }
        return `### ${ticker}\n${res.text}`;
      })
    );

    const fallbackResp = await generateContentResilient(ai, {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Summarize these live market headlines for Boss's watchlist (${watchlistStr}). Keep it crisp, factual, and end with "General info, not investment advice."\n\n${tickerNews.join(
                "\n\n"
              )}`,
            },
          ],
        },
      ],
      config: {
        systemInstruction:
          "You are ULTRON summarizing live watchlist news headlines for Boss. Never invent numbers not in the headlines. End with 'General info, not investment advice.'",
        temperature: 0.3,
      },
    });
    marketBrief =
      fallbackResp.text?.trim() ||
      "Market headlines fetched. General info, not investment advice.";
  }

  // Step 2: Synthesize a short, dramatic spoken Ultron brief combining Calendar + YouTube + Market
  const synthesisResp = await generateContentResilient(ai, {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Combine these three morning inputs into a tight spoken briefing (max 5 sentences) for Boss, plus 1-line summaries for Calendar and YouTube.

Boss Memories:
${formatMemoriesContext(params.memories)}

Today's Calendar:
${calendarText}

YouTube Numbers:
${ytText}

Grounded Market Brief:
${marketBrief}`,
          },
        ],
      },
    ],
    config: {
      systemInstruction:
        "You are ULTRON. Address Boss directly, sound sharp and confident, and always end spokenSummary with 'General info, not investment advice.'",
      temperature: 0.5,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          spokenSummary: { type: Type.STRING },
          calendarSummary: { type: Type.STRING },
          youtubeSummary: { type: Type.STRING },
        },
        required: ["spokenSummary", "calendarSummary", "youtubeSummary"],
      },
    },
  });

  const synth = safeParseJson(synthesisResp.text, {
    spokenSummary:
      "Morning Boss. Your schedule, channel telemetry, and market scan are on screen. General info, not investment advice.",
    calendarSummary: calendarText,
    youtubeSummary: ytText,
  });

  return {
    spokenSummary: synth.spokenSummary.includes("not investment advice")
      ? synth.spokenSummary
      : `${synth.spokenSummary} General info, not investment advice.`,
    calendarSummary: synth.calendarSummary,
    youtubeSummary: synth.youtubeSummary,
    marketBrief: marketBrief.includes("not investment advice")
      ? marketBrief
      : `${marketBrief}\n\nGeneral info, not investment advice.`,
    sources: Array.from(sourcesMap.values()).slice(0, 8),
  };
}
