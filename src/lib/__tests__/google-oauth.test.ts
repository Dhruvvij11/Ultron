import assert from "node:assert/strict";
import test from "node:test";
import {
  fetchTodayCalendarEvents,
  fetchYouTubeOverview,
  GoogleApiError,
  searchYouTubeVideo,
} from "../google-apis";
import {
  CALENDAR_READ_SCOPE,
  getGoogleRedirectUri,
  READONLY_SCOPES,
  YOUTUBE_READ_SCOPE,
} from "../google-auth";
import { decryptSession, encryptSession } from "../session-crypto";

test("READONLY_SCOPES only includes requested read-only YouTube & Calendar scopes", () => {
  assert.deepEqual([...READONLY_SCOPES], [
    "openid",
    "email",
    "profile",
    "https://www.googleapis.com/auth/youtube.readonly",
    "https://www.googleapis.com/auth/calendar.events.readonly",
  ]);
  assert.equal(YOUTUBE_READ_SCOPE, "https://www.googleapis.com/auth/youtube.readonly");
  assert.equal(
    CALENDAR_READ_SCOPE,
    "https://www.googleapis.com/auth/calendar.events.readonly"
  );
  assert.ok(!READONLY_SCOPES.some((s) => s.includes("force-ssl")));
  assert.ok(!READONLY_SCOPES.some((s) => s.endsWith("/calendar.events")));
});

test("fetchTodayCalendarEvents sends Bearer token and parses today's events", async () => {
  const originalFetch = globalThis.fetch;
  let seenUrl = "";
  let seenAuth = "";

  const now = new Date();
  const dateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seenUrl = String(input);
    const headers = init?.headers as Record<string, string>;
    seenAuth = headers?.Authorization || "";
    return new Response(
      JSON.stringify({
        items: [
          {
            id: "ev_1",
            summary: "Ultron Architecture Sync",
            start: { dateTime: `${dateStr}T16:00:00+05:30` },
            end: { dateTime: `${dateStr}T17:00:00+05:30` },
            htmlLink: "https://calendar.google.com/event?eid=1",
          },
          {
            id: "ev_other",
            summary: "Other Day Event",
            start: { date: "2099-01-01" },
            end: { date: "2099-01-02" },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  try {
    const events = await fetchTodayCalendarEvents("ya29.mock-token", "Asia/Kolkata");
    assert.ok(seenUrl.startsWith("https://www.googleapis.com/calendar/v3/calendars/primary/events?"));
    assert.equal(seenAuth, "Bearer ya29.mock-token");
    assert.equal(events.length, 1);
    assert.equal(events[0].summary, "Ultron Architecture Sync");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchYouTubeOverview fetches channel, videos, and top comments", async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/youtube/v3/channels")) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: "UC_TEST_123",
              snippet: { title: "Dhruv Tech" },
              statistics: {
                subscriberCount: "12500",
                viewCount: "450000",
                videoCount: "42",
              },
              contentDetails: {
                relatedPlaylists: { uploads: "UU_TEST_123" },
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.includes("/youtube/v3/playlistItems")) {
      return new Response(
        JSON.stringify({
          items: [{ contentDetails: { videoId: "VID_1" } }],
        }),
        { status: 200 }
      );
    }
    if (url.includes("/youtube/v3/videos")) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: "VID_1",
              snippet: { title: "Building Ultron AI", publishedAt: "2026-11-30T10:00:00Z" },
              statistics: { viewCount: "3200", likeCount: "240", commentCount: "18" },
            },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.includes("/youtube/v3/commentThreads")) {
      return new Response(
        JSON.stringify({
          items: [
            {
              snippet: {
                videoId: "VID_1",
                topLevelComment: {
                  id: "CMT_1",
                  snippet: {
                    authorDisplayName: "Viewer1",
                    textOriginal: "Awesome build!",
                    likeCount: 12,
                    publishedAt: "2026-11-30T12:00:00Z",
                  },
                },
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    return new Response("Not Found", { status: 404 });
  }) as typeof fetch;

  try {
    const overview = await fetchYouTubeOverview("ya29.mock-token");
    assert.equal(overview.channel?.title, "Dhruv Tech");
    assert.equal(overview.channel?.subscriberCount, "12500");
    assert.equal(overview.videos.length, 1);
    assert.equal(overview.videos[0].title, "Building Ultron AI");
    assert.equal(overview.comments.length, 1);
    assert.equal(overview.comments[0].text, "Awesome build!");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GoogleApiError preserves 401 status for revoked tokens", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ error: { code: 401, message: "Invalid Credentials" } }), {
      status: 401,
    })) as typeof fetch;

  try {
    await assert.rejects(
      () => fetchYouTubeOverview("ya29.expired"),
      (err: unknown) => err instanceof GoogleApiError && err.status === 401
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Encrypted session preserves refreshToken and expiresAt securely", () => {
  const secret = "unit-test-secret-key-32-chars-minimum";
  const sealed = encryptSession(
    {
      accessToken: "ya29.secret-access",
      refreshToken: "1//secret-refresh",
      expiresAt: 1999999999999,
      scopes: [...READONLY_SCOPES],
      email: "boss@example.com",
    },
    secret
  );
  assert.ok(!sealed.includes("ya29.secret-access"));
  assert.ok(!sealed.includes("1//secret-refresh"));
  const decoded = decryptSession(sealed, secret);
  assert.equal(decoded?.refreshToken, "1//secret-refresh");
  assert.deepEqual(decoded?.scopes, [...READONLY_SCOPES]);
});

test("searchYouTubeVideo resolves videoId and title using youtube.readonly", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    assert.ok(url.includes("/youtube/v3/search?"));
    assert.ok(url.includes("q=Believer+Imagine+Dragons"));
    return new Response(
      JSON.stringify({
        items: [
          {
            id: { videoId: "7wtfhZwyrcc" },
            snippet: {
              title: "Imagine Dragons - Believer",
              channelTitle: "ImagineDragonsVEVO",
            },
          },
        ],
      }),
      { status: 200 }
    );
  }) as typeof fetch;

  try {
    const res = await searchYouTubeVideo("ya29.mock", "Believer Imagine Dragons");
    assert.deepEqual(res, {
      videoId: "7wtfhZwyrcc",
      title: "Imagine Dragons - Believer",
      channelTitle: "ImagineDragonsVEVO",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("getGoogleRedirectUri ignores localhost env override when running on Vercel domain", () => {
  const prevRedirect = process.env.GOOGLE_REDIRECT_URI;
  const prevAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  process.env.GOOGLE_REDIRECT_URI = "http://localhost:3000/api/auth/google/callback";
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";

  try {
    const prodReq = {
      nextUrl: new URL("https://ultron-weld-alpha.vercel.app/api/auth/google"),
    } as unknown as import("next/server").NextRequest;
    assert.equal(
      getGoogleRedirectUri(prodReq),
      "https://ultron-weld-alpha.vercel.app/api/auth/google/callback"
    );

    const localReq = {
      nextUrl: new URL("http://localhost:3000/api/auth/google"),
    } as unknown as import("next/server").NextRequest;
    assert.equal(
      getGoogleRedirectUri(localReq),
      "http://localhost:3000/api/auth/google/callback"
    );
  } finally {
    if (prevRedirect === undefined) delete process.env.GOOGLE_REDIRECT_URI;
    else process.env.GOOGLE_REDIRECT_URI = prevRedirect;
    if (prevAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = prevAppUrl;
  }
});
