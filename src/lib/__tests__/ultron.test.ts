import assert from "node:assert/strict";
import test from "node:test";
import {
  decryptSession,
  encryptSession,
  type GoogleSessionData,
} from "../session-crypto";
import { mergeMemories, selectRelevantMemories } from "../memory-store";
import {
  extractCityFromWeatherQuery,
  isRealtimeWebQuery,
  isWeatherQuery,
  parseGoogleNewsRss,
} from "../live-search";
import { formatLocalDateTimeContext } from "../time-utils";
import { extractWakeCommand } from "../voice-utils";

test("encryptSession and decryptSession round-trip and reject tampering", () => {
  const secret = "test-super-secret-key-32-chars-minimum";
  const payload: GoogleSessionData = {
    accessToken: "ya29.test-token",
    refreshToken: "1//refresh-token",
    expiresAt: Date.now() + 3600_000,
    scopes: [
      "openid",
      "email",
      "https://www.googleapis.com/auth/youtube.readonly",
    ],
    email: "boss@example.com",
    name: "Boss",
  };

  const sealed = encryptSession(payload, secret);
  const unsealed = decryptSession(sealed, secret);
  assert.deepEqual(unsealed, payload);

  // Wrong secret must fail
  assert.equal(decryptSession(sealed, "wrong-secret"), null);

  // Tampered token must fail
  const tampered = sealed.slice(0, -4) + "AAAA";
  assert.equal(decryptSession(tampered, secret), null);
});

test("mergeMemories deduplicates and updates richer phrasing", () => {
  const first = mergeMemories(
    [],
    [
      { content: "User name is Dhruv", category: "identity", importance: "high" },
      { content: "Tracks NVDA stock", category: "watchlist", importance: "normal" },
    ],
    "chat"
  );
  assert.equal(first.added.length, 2);

  const second = mergeMemories(
    first.next,
    [
      { content: "User name is Dhruv", category: "identity", importance: "high" },
      {
        content: "User name is Dhruv and builds AI apps",
        category: "identity",
        importance: "high",
      },
    ],
    "chat"
  );
  // Richer identity entry updates existing instead of duplicating
  assert.equal(second.next.length, 2);
  assert.ok(
    second.next.some((m) => m.content === "User name is Dhruv and builds AI apps")
  );
});

test("selectRelevantMemories prioritizes identity and keyword matches", () => {
  const now = new Date().toISOString();
  const memories = [
    {
      id: "1",
      content: "Prefers dark espresso in the morning",
      category: "preferences" as const,
      importance: "normal" as const,
      source: "chat" as const,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "2",
      content: "User name is Dhruv",
      category: "identity" as const,
      importance: "high" as const,
      source: "manual" as const,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "3",
      content: "Meeting with Rahul about YouTube sponsorship",
      category: "meeting" as const,
      importance: "normal" as const,
      source: "meeting" as const,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const picked = selectRelevantMemories("What did Rahul say about YouTube?", memories, 2);
  assert.equal(picked.length, 2);
  const ids = picked.map((m) => m.id);
  assert.ok(ids.includes("2")); // identity + high
  assert.ok(ids.includes("3")); // keyword match Rahul + YouTube
});

test("extractWakeCommand parses wake phrase and trailing Hinglish/English command", () => {
  assert.deepEqual(extractWakeCommand("Hey Ultron, meeting kal 4 baje set karo"), {
    detected: true,
    command: "meeting kal 4 baje set karo",
  });
  assert.deepEqual(extractWakeCommand("Hey Ultron"), {
    detected: true,
    command: "",
  });
  assert.deepEqual(extractWakeCommand("hello world"), {
    detected: false,
    command: "",
  });
});

test("live-search helpers detect weather/realtime queries and parse RSS", () => {
  assert.equal(isWeatherQuery("what is the weather in Mumbai today?"), true);
  assert.equal(isWeatherQuery("set a meeting tomorrow"), false);
  assert.equal(isRealtimeWebQuery("latest news on Nifty"), true);
  assert.equal(extractCityFromWeatherQuery("weather in Mumbai today?"), "Mumbai");
  assert.equal(extractCityFromWeatherQuery("what's the weather today"), null);

  const sampleRss = `<rss><channel>
    <item><title><![CDATA[Markets rally today - Reuters]]></title><link>https://example.com/1</link><pubDate>Tue, 01 Dec 2026</pubDate></item>
  </channel></rss>`;
  const items = parseGoogleNewsRss(sampleRss, 3);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "Markets rally today - Reuters");
  assert.equal(items[0].url, "https://example.com/1");
});

test("formatLocalDateTimeContext formats local IST timestamp with +05:30 offset", () => {
  const fixedUtc = new Date("2026-12-01T14:47:41.000Z"); // 20:17:41 IST
  const ctx = formatLocalDateTimeContext("Asia/Kolkata", fixedUtc);
  assert.equal(ctx.timeZone, "Asia/Kolkata");
  assert.equal(ctx.localIsoWithOffset, "2026-12-01T20:17:41+05:30");
  assert.ok(ctx.humanLocal.includes("2026"));
  assert.ok(ctx.humanLocal.toLowerCase().includes("pm"));
});
