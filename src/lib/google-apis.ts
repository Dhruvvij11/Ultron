import type {
  CalendarEventItem,
  YouTubeChannelStats,
  YouTubeCommentItem,
  YouTubeOverviewData,
  YouTubeVideoItem,
} from "./types";

export class GoogleApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function googleFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new GoogleApiError(
      res.status,
      `Google API error (${res.status}): ${errText}`
    );
  }
  return (await res.json()) as T;
}

export async function fetchTodayCalendarEvents(
  accessToken: string,
  timeZone = "Asia/Kolkata"
): Promise<CalendarEventItem[]> {
  const now = new Date();
  const dateFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const localDate = dateFmt.format(now); // YYYY-MM-DD

  // Query a generous +/- 12h window around local day and let Google return local events
  const startOfDay = new Date(`${localDate}T00:00:00`);
  const endOfDay = new Date(`${localDate}T23:59:59`);
  const timeMin = new Date(startOfDay.getTime() - 12 * 3600 * 1000).toISOString();
  const timeMax = new Date(endOfDay.getTime() + 12 * 3600 * 1000).toISOString();

  const params = new URLSearchParams({
    timeMin,
    timeMax,
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "25",
    timeZone,
  });

  interface RawCalendarResp {
    items?: Array<{
      id: string;
      summary?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      location?: string;
      htmlLink?: string;
      attendees?: Array<unknown>;
    }>;
  }

  const data = await googleFetch<RawCalendarResp>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    accessToken
  );

  const items = data.items || [];
  return items
    .filter((ev) => {
      const startVal = ev.start?.dateTime || ev.start?.date || "";
      if (!startVal) return false;
      if (ev.start?.date) return ev.start.date === localDate;
      const evDate = dateFmt.format(new Date(startVal));
      return evDate === localDate;
    })
    .map((ev) => ({
      id: ev.id,
      summary: ev.summary || "(Untitled Event)",
      start: ev.start?.dateTime || ev.start?.date || "",
      end: ev.end?.dateTime || ev.end?.date || "",
      location: ev.location,
      htmlLink: ev.htmlLink,
      attendeesCount: ev.attendees?.length || 0,
    }));
}

export async function createCalendarEvent(
  accessToken: string,
  input: {
    title: string;
    startIso: string;
    endIso: string;
    description?: string;
    location?: string;
    timeZone?: string;
  }
): Promise<{ id: string; htmlLink?: string; summary: string }> {
  const payload = {
    summary: input.title,
    description: input.description || "Scheduled via ULTRON",
    location: input.location,
    start: {
      dateTime: input.startIso,
      timeZone: input.timeZone || "Asia/Kolkata",
    },
    end: {
      dateTime: input.endIso,
      timeZone: input.timeZone || "Asia/Kolkata",
    },
  };

  return googleFetch<{ id: string; htmlLink?: string; summary: string }>(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    accessToken,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchYouTubeOverview(
  accessToken: string
): Promise<YouTubeOverviewData> {
  interface ChannelResp {
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        thumbnails?: { default?: { url?: string } };
      };
      statistics?: {
        subscriberCount?: string;
        viewCount?: string;
        videoCount?: string;
      };
      contentDetails?: {
        relatedPlaylists?: { uploads?: string };
      };
    }>;
  }

  const channelData = await googleFetch<ChannelResp>(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true",
    accessToken
  );

  const ch = channelData.items?.[0];
  if (!ch) {
    return { channel: null, videos: [], comments: [] };
  }

  const channel: YouTubeChannelStats = {
    channelId: ch.id,
    title: ch.snippet?.title || "My Channel",
    subscriberCount: ch.statistics?.subscriberCount || "0",
    viewCount: ch.statistics?.viewCount || "0",
    videoCount: ch.statistics?.videoCount || "0",
    thumbnail: ch.snippet?.thumbnails?.default?.url,
  };

  const uploadsPlaylistId = ch.contentDetails?.relatedPlaylists?.uploads;
  let videos: YouTubeVideoItem[] = [];

  if (uploadsPlaylistId) {
    interface PlaylistResp {
      items?: Array<{
        contentDetails?: { videoId?: string };
      }>;
    }
    const plData = await googleFetch<PlaylistResp>(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(
        uploadsPlaylistId
      )}&maxResults=6`,
      accessToken
    );

    const videoIds = (plData.items || [])
      .map((i) => i.contentDetails?.videoId)
      .filter((id): id is string => Boolean(id));

    if (videoIds.length > 0) {
      interface VideosResp {
        items?: Array<{
          id: string;
          snippet?: {
            title?: string;
            publishedAt?: string;
            thumbnails?: { medium?: { url?: string } };
          };
          statistics?: {
            viewCount?: string;
            likeCount?: string;
            commentCount?: string;
          };
        }>;
      }

      const vData = await googleFetch<VideosResp>(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(
          videoIds.join(",")
        )}`,
        accessToken
      );

      videos = (vData.items || []).map((v) => ({
        id: v.id,
        title: v.snippet?.title || "Untitled Video",
        publishedAt: v.snippet?.publishedAt || "",
        viewCount: v.statistics?.viewCount || "0",
        likeCount: v.statistics?.likeCount || "0",
        commentCount: v.statistics?.commentCount || "0",
        thumbnail: v.snippet?.thumbnails?.medium?.url,
      }));
    }
  }

  let comments: YouTubeCommentItem[] = [];
  const videoTitleById = new Map(videos.map((v) => [v.id, v.title]));

  try {
    interface CommentThreadResp {
      items?: Array<{
        snippet?: {
          videoId?: string;
          topLevelComment?: {
            id: string;
            snippet?: {
              authorDisplayName?: string;
              textDisplay?: string;
              textOriginal?: string;
              likeCount?: number;
              publishedAt?: string;
            };
          };
        };
      }>;
    }

    const cData = await googleFetch<CommentThreadResp>(
      `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&allThreadsRelatedToChannelId=${encodeURIComponent(
        ch.id
      )}&order=relevance&maxResults=10`,
      accessToken
    );

    comments = (cData.items || [])
      .map((item) => {
        const top = item.snippet?.topLevelComment;
        const vid = item.snippet?.videoId || "";
        if (!top?.id || !top.snippet) return null;
        return {
          id: top.id,
          videoId: vid,
          videoTitle: videoTitleById.get(vid),
          authorName: top.snippet.authorDisplayName || "Viewer",
          text: top.snippet.textOriginal || top.snippet.textDisplay || "",
          likeCount: top.snippet.likeCount || 0,
          publishedAt: top.snippet.publishedAt || "",
        } satisfies YouTubeCommentItem;
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);
  } catch {
    // Some channels have comments disabled or unavailable on channel-wide thread query
    comments = [];
  }

  return { channel, videos, comments };
}

export async function postYouTubeCommentReply(
  accessToken: string,
  parentId: string,
  textOriginal: string
): Promise<{ id: string }> {
  return googleFetch<{ id: string }>(
    "https://www.googleapis.com/youtube/v3/comments?part=snippet",
    accessToken,
    {
      method: "POST",
      body: JSON.stringify({
        snippet: {
          parentId,
          textOriginal,
        },
      }),
    }
  );
}

export async function searchYouTubeVideo(
  accessToken: string,
  query: string
): Promise<{
  videoId: string;
  title: string;
  channelTitle: string;
} | null> {
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    maxResults: "1",
    q: query,
  });
  interface SearchResp {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: { title?: string; channelTitle?: string };
    }>;
  }
  const data = await googleFetch<SearchResp>(
    `https://www.googleapis.com/youtube/v3/search?${params.toString()}`,
    accessToken
  );
  const first = data.items?.[0];
  const videoId = first?.id?.videoId;
  if (!videoId) return null;
  return {
    videoId,
    title: first.snippet?.title || query,
    channelTitle: first.snippet?.channelTitle || "YouTube",
  };
}
