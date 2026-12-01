import { getServerEnv } from "./env";
import type { GroundingSource } from "./types";

const WEATHER_CODE_MAP: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  71: "Slight snow",
  80: "Rain showers",
  95: "Thunderstorm",
};

const TZ_DEFAULT_CITY: Record<
  string,
  { name: string; lat: number; lon: number }
> = {
  "Asia/Kolkata": { name: "New Delhi", lat: 28.6139, lon: 77.209 },
  "Asia/Calcutta": { name: "New Delhi", lat: 28.6139, lon: 77.209 },
  "America/New_York": { name: "New York", lat: 40.7128, lon: -74.006 },
  "Europe/London": { name: "London", lat: 51.5072, lon: -0.1276 },
  "Asia/Dubai": { name: "Dubai", lat: 25.2048, lon: 55.2708 },
  "Asia/Singapore": { name: "Singapore", lat: 1.3521, lon: 103.8198 },
};

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export function parseGoogleNewsRss(
  xml: string,
  limit = 5
): Array<{ title: string; url: string; pubDate: string }> {
  const items: Array<{ title: string; url: string; pubDate: string }> = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null && items.length < limit) {
    const block = match[1];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
    const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);

    const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : "";
    const url = linkMatch ? decodeXmlEntities(linkMatch[1]) : "";
    const pubDate = dateMatch ? decodeXmlEntities(dateMatch[1]) : "";

    if (title) {
      items.push({ title, url, pubDate });
    }
  }
  return items;
}

export function extractCityFromWeatherQuery(query: string): string | null {
  const m = query.match(
    /\b(?:in|at|for|of|ki|ka|me|mein)\s+([a-zA-Z\s]{2,30}?)(?:\s+(?:today|tomorrow|now|weather|mausam|temp|temperature|aaj|kal)|[?.!]|$)/i
  );
  if (m?.[1]) {
    const candidate = m[1]
      .replace(/\b(today|tomorrow|now|the|my|city|weather|mausam)\b/gi, "")
      .trim();
    if (candidate.length >= 2) return candidate;
  }
  return null;
}

export async function fetchLiveWeather(
  query: string,
  timeZone = "Asia/Kolkata"
): Promise<string> {
  const explicitCity = extractCityFromWeatherQuery(query);
  let target = TZ_DEFAULT_CITY[timeZone] || {
    name: "New Delhi",
    lat: 28.6139,
    lon: 77.209,
  };

  if (explicitCity) {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        explicitCity
      )}&count=1`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (geoRes.ok) {
      const geoData = (await geoRes.json()) as {
        results?: Array<{
          name: string;
          country?: string;
          latitude: number;
          longitude: number;
        }>;
      };
      const first = geoData.results?.[0];
      if (first) {
        target = {
          name: first.country ? `${first.name}, ${first.country}` : first.name,
          lat: first.latitude,
          lon: first.longitude,
        };
      }
    }
  }

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${target.lat}&longitude=${target.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`;
  const wRes = await fetch(weatherUrl, { signal: AbortSignal.timeout(4500) });
  if (!wRes.ok) {
    throw new Error(`Weather API failed (${wRes.status})`);
  }

  const data = (await wRes.json()) as {
    current?: {
      temperature_2m?: number;
      apparent_temperature?: number;
      relative_humidity_2m?: number;
      weather_code?: number;
      wind_speed_10m?: number;
    };
    daily?: {
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
    };
  };

  const cur = data.current;
  if (!cur) return `Weather telemetry unavailable for ${target.name}.`;
  const desc =
    WEATHER_CODE_MAP[cur.weather_code ?? -1] || "Current conditions";
  const hi = data.daily?.temperature_2m_max?.[0];
  const lo = data.daily?.temperature_2m_min?.[0];

  return `Live Weather for ${target.name}: ${desc}, ${cur.temperature_2m}°C (feels like ${cur.apparent_temperature}°C), humidity ${cur.relative_humidity_2m}%, wind ${cur.wind_speed_10m} km/h.${
    hi !== undefined && lo !== undefined
      ? ` Today's high ${hi}°C / low ${lo}°C.`
      : ""
  }`;
}

export async function fetchLiveNewsSnippets(
  query: string,
  limit = 5
): Promise<{ text: string; sources: GroundingSource[] }> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
    query
  )}&hl=en-IN&gl=IN&ceid=IN:en`;
  const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
  if (!res.ok) {
    return { text: "Live news search unavailable.", sources: [] };
  }
  const xml = await res.text();
  const items = parseGoogleNewsRss(xml, limit);
  if (items.length === 0) {
    return { text: `No recent news found for "${query}".`, sources: [] };
  }

  return {
    text: items
      .map(
        (item) =>
          `- ${item.title}${item.pubDate ? ` (${item.pubDate})` : ""}`
      )
      .join("\n"),
    sources: items
      .filter((i) => i.url)
      .map((i) => ({ title: i.title, url: i.url })),
  };
}

export async function fetchTavilyOrSerperSearch(
  query: string
): Promise<string | null> {
  const { tavilyApiKey, serperApiKey } = getServerEnv();

  if (tavilyApiKey) {
    try {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: tavilyApiKey,
          query,
          search_depth: "basic",
          include_answer: true,
          max_results: 5,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          answer?: string;
          results?: Array<{ title?: string; url?: string; content?: string }>;
        };
        const snippets = (data.results || [])
          .map((r) => `- ${r.title}: ${(r.content || "").slice(0, 260)} (${r.url})`)
          .join("\n");
        if (data.answer || snippets) {
          return `Web Search Results:\n${data.answer ? `Summary: ${data.answer}\n` : ""}${snippets}`;
        }
      }
    } catch {
      // Fall through
    }
  }

  if (serperApiKey) {
    try {
      const res = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: {
          "X-API-KEY": serperApiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ q: query, num: 5 }),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          answerBox?: { snippet?: string; answer?: string; title?: string };
          organic?: Array<{ title?: string; link?: string; snippet?: string }>;
        };
        const box = data.answerBox?.answer || data.answerBox?.snippet || "";
        const organic = (data.organic || [])
          .slice(0, 5)
          .map((r) => `- ${r.title}: ${r.snippet || ""} (${r.link})`)
          .join("\n");
        if (box || organic) {
          return `Google Search Results:\n${box ? `Answer Box: ${box}\n` : ""}${organic}`;
        }
      }
    } catch {
      // Fall through
    }
  }

  return null;
}

export async function fetchWikipediaSummary(query: string): Promise<string | null> {
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&format=json&srlimit=2`;
    const res = await fetch(searchUrl, { signal: AbortSignal.timeout(3500) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      query?: { search?: Array<{ title: string; snippet: string }> };
    };
    const items = data.query?.search || [];
    if (!items.length) return null;
    return items
      .map(
        (item) =>
          `- ${item.title}: ${item.snippet.replace(/<[^>]+>/g, "").trim()}`
      )
      .join("\n");
  } catch {
    return null;
  }
}

export function isWeatherQuery(text: string): boolean {
  return /\b(weather|mausam|temperature|temp|forecast|rain|barish|garmi|sardi|humidity|aqi)\b/i.test(
    text
  );
}

export function isRealtimeWebQuery(text: string): boolean {
  return /\b(weather|mausam|temperature|forecast|rain|barish|news|headline|headlines|latest|today'?s?\s+(?:news|price|rate|score|match|weather)|stock\s+price|nifty|sensex|bitcoin|btc|gold\s+price|dollar\s+rate|usd\s+to\s+inr|cricket\s+score|who\s+won)\b/i.test(
    text
  );
}
