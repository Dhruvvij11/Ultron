export type MemoryCategory =
  | "identity"
  | "goals"
  | "preferences"
  | "people"
  | "tasks"
  | "meeting"
  | "watchlist"
  | "general";

export interface MemoryItem {
  id: string;
  content: string;
  category: MemoryCategory;
  importance: "high" | "normal";
  source: "chat" | "meeting" | "manual";
  createdAt: string;
  updatedAt: string;
}

export interface MemoryUpdateInput {
  content: string;
  category: MemoryCategory;
  importance?: "high" | "normal";
}

export type CoreState = "idle" | "standby" | "listening" | "thinking" | "speaking";

export interface DraftCalendarEvent {
  title: string;
  startIso: string;
  endIso: string;
  description?: string;
  location?: string;
  status?: "draft" | "created" | "needs_scope" | "error";
  eventLink?: string;
  errorMessage?: string;
}

export interface DraftYouTubeReply {
  commentId: string;
  authorName: string;
  originalComment: string;
  videoTitle?: string;
  draftReply: string;
  status: "pending" | "posted" | "needs_scope" | "error";
  errorMessage?: string;
}

export interface PlayMediaAction {
  platform: "youtube";
  query: string;
  videoId?: string;
  title?: string;
  channelTitle?: string;
  url: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  language?: "en" | "hinglish" | "hi";
  savedMemories?: string[];
  calendarDraft?: DraftCalendarEvent;
  mediaAction?: PlayMediaAction;
  youtubeIdeas?: Array<{
    title: string;
    hook: string;
    angle: string;
  }>;
  youtubeReplyDrafts?: DraftYouTubeReply[];
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  htmlLink?: string;
  attendeesCount?: number;
}

export interface YouTubeChannelStats {
  channelId: string;
  title: string;
  subscriberCount: string;
  viewCount: string;
  videoCount: string;
  thumbnail?: string;
}

export interface YouTubeVideoItem {
  id: string;
  title: string;
  publishedAt: string;
  viewCount: string;
  likeCount: string;
  commentCount: string;
  thumbnail?: string;
}

export interface YouTubeCommentItem {
  id: string;
  videoId: string;
  videoTitle?: string;
  authorName: string;
  text: string;
  likeCount: number;
  publishedAt: string;
}

export interface YouTubeOverviewData {
  channel: YouTubeChannelStats | null;
  videos: YouTubeVideoItem[];
  comments: YouTubeCommentItem[];
}

export interface GoogleAuthStatus {
  configured: boolean;
  connected: boolean;
  email?: string;
  name?: string;
  scopes: string[];
  hasCalendarRead: boolean;
  hasCalendarWrite: boolean;
  hasYouTubeRead: boolean;
  hasYouTubeWrite: boolean;
}

export interface MeetingSummaryResult {
  title: string;
  summary: string;
  keyPoints: string[];
  actionItems: Array<{
    task: string;
    owner?: string;
    due?: string;
  }>;
  memorySummary: string;
}

export interface GroundingSource {
  title: string;
  url: string;
}

export interface MorningBriefResult {
  generatedAt: string;
  disclaimer: string;
  spokenSummary: string;
  calendarSummary: string;
  youtubeSummary: string;
  marketBrief: string;
  watchlistUsed: string[];
  sources: GroundingSource[];
}
