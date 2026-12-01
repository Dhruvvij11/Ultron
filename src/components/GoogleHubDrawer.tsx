"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  Check,
  ExternalLink,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import type {
  CalendarEventItem,
  DraftYouTubeReply,
  GoogleAuthStatus,
  MemoryItem,
  YouTubeOverviewData,
} from "@/lib/types";

interface GoogleHubDrawerProps {
  open: boolean;
  onClose: () => void;
  authStatus: GoogleAuthStatus | null;
  memories: MemoryItem[];
  onRefreshStatus: () => Promise<void>;
}

export function GoogleHubDrawer({
  open,
  onClose,
  authStatus,
  memories,
  onRefreshStatus,
}: GoogleHubDrawerProps) {
  const [tab, setTab] = useState<"calendar" | "youtube">("calendar");
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [yt, setYt] = useState<YouTubeOverviewData | null>(null);
  const [ideas, setIdeas] = useState<
    Array<{ title: string; hook: string; angle: string }>
  >([]);
  const [draftReplies, setDraftReplies] = useState<DraftYouTubeReply[]>([]);
  const [loadingCal, setLoadingCal] = useState(false);
  const [loadingYt, setLoadingYt] = useState(false);
  const [loadingIdeas, setLoadingIdeas] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Quick calendar event form
  const [evTitle, setEvTitle] = useState("");
  const [evDate, setEvDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [evTime, setEvTime] = useState("16:00");
  const [creatingEv, setCreatingEv] = useState(false);

  const loadCalendar = useCallback(async () => {
    if (!authStatus?.connected) return;
    setLoadingCal(true);
    setError(null);
    try {
      const tz =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const res = await fetch(
        `/api/google/calendar?tz=${encodeURIComponent(tz)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Calendar fetch failed");
      setEvents(data.events || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Calendar fetch error");
    } finally {
      setLoadingCal(false);
    }
  }, [authStatus?.connected]);

  const loadYouTube = useCallback(async () => {
    if (!authStatus?.connected) return;
    setLoadingYt(true);
    setError(null);
    try {
      const res = await fetch("/api/google/youtube");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "YouTube fetch failed");
      setYt(data as YouTubeOverviewData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "YouTube fetch error");
    } finally {
      setLoadingYt(false);
    }
  }, [authStatus?.connected]);

  useEffect(() => {
    if (open && authStatus?.connected) {
      loadCalendar();
      loadYouTube();
    }
  }, [open, authStatus?.connected, loadCalendar, loadYouTube]);

  const handleGenerateIdeas = async () => {
    setLoadingIdeas(true);
    setError(null);
    try {
      const res = await fetch("/api/google/youtube/ideate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memories }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate ideas");
      setIdeas(data.ideas || []);
      setDraftReplies(data.replyDrafts || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to ideate");
    } finally {
      setLoadingIdeas(false);
    }
  };

  const handleApproveReply = async (index: number) => {
    const item = draftReplies[index];
    if (!item) return;

    try {
      const res = await fetch("/api/google/youtube/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commentId: item.commentId,
          replyText: item.draftReply,
        }),
      });
      const data = await res.json();
      if (res.status === 403 && data.needsScope === "youtube_write") {
        setDraftReplies((prev) =>
          prev.map((d, i) =>
            i === index
              ? {
                  ...d,
                  status: "needs_scope",
                  errorMessage:
                    "Read-only YouTube scope active. Click 'Grant YouTube Reply Scope' to publish.",
                }
              : d
          )
        );
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || "Post failed");
      }
      setDraftReplies((prev) =>
        prev.map((d, i) => (i === index ? { ...d, status: "posted" } : d))
      );
    } catch (err) {
      setDraftReplies((prev) =>
        prev.map((d, i) =>
          i === index
            ? {
                ...d,
                status: "error",
                errorMessage: err instanceof Error ? err.message : "Failed",
              }
            : d
        )
      );
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    setCreatingEv(true);
    setError(null);
    try {
      const tz =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const start = new Date(`${evDate}T${evTime}:00`);
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      const res = await fetch("/api/google/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: evTitle.trim(),
          startIso: start.toISOString(),
          endIso: end.toISOString(),
          timeZone: tz,
        }),
      });
      const data = await res.json();
      if (res.status === 403 && data.needsScope === "calendar_write") {
        setError(
          "Currently connected with Read-Only scopes. Use 'Enable Calendar Write' above to create events."
        );
        return;
      }
      if (!res.ok) throw new Error(data.error || "Could not create event");
      setEvTitle("");
      await loadCalendar();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create event");
    } finally {
      setCreatingEv(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setEvents([]);
    setYt(null);
    await onRefreshStatus();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
      <div className="glass-panel flex h-full w-full max-w-xl flex-col border-l border-cyan-400/25">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 className="hud-font text-sm font-bold tracking-[0.18em] text-white">
              GOOGLE COMMAND HUB
            </h2>
            <p className="text-xs text-slate-400">
              OAuth Read-Only First • YouTube Studio &amp; Calendar
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* OAuth Status Banner */}
        <div className="border-b border-white/10 bg-black/40 px-5 py-3.5 space-y-2.5">
          {!authStatus?.configured ? (
            <p className="text-xs text-amber-300">
              Add <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>,
              and <code>SESSION_SECRET</code> in <code>.env.local</code> to enable
              Google sign-in.
            </p>
          ) : authStatus.connected ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-emerald-300">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    Connected as <strong>{authStatus.email || authStatus.name}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-slate-300 hover:border-[#ff3046]/50 hover:text-white cursor-pointer"
                >
                  <LogOut className="h-3 w-3" /> Disconnect
                </button>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px]">
                <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-cyan-200">
                  Read-Only: Active
                </span>
                {authStatus.hasCalendarWrite ? (
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-0.5 text-emerald-200">
                    Calendar Write: Enabled
                  </span>
                ) : (
                  <a
                    href="/api/auth/google?mode=calendar_write"
                    className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 text-amber-200 hover:bg-amber-400/20"
                  >
                    + Enable Calendar Write
                  </a>
                )}
                {authStatus.hasYouTubeWrite ? (
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-0.5 text-emerald-200">
                    YouTube Post: Enabled
                  </span>
                ) : (
                  <a
                    href="/api/auth/google?mode=youtube_write"
                    className="rounded-full border border-[#ff3046]/40 bg-[#ff3046]/10 px-2.5 py-0.5 text-red-200 hover:bg-[#ff3046]/20"
                  >
                    + Grant YouTube Reply Scope
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-300">
                Sign in with read-only YouTube &amp; Calendar access first.
              </span>
              <a
                href="/api/auth/google?mode=readonly"
                className="shrink-0 rounded-xl bg-gradient-to-r from-[#ff3046] to-cyan-500 px-4 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(255,48,70,0.3)]"
              >
                Connect Google (Read-Only)
              </a>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex border-b border-white/10 px-5 pt-2">
          <button
            type="button"
            onClick={() => setTab("calendar")}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold tracking-wider uppercase cursor-pointer ${
              tab === "calendar"
                ? "border-cyan-400 text-cyan-300"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            <Calendar className="h-3.5 w-3.5" /> Calendar
          </button>
          <button
            type="button"
            onClick={() => setTab("youtube")}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold tracking-wider uppercase cursor-pointer ${
              tab === "youtube"
                ? "border-[#ff3046] text-[#ff3046]"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            <Video className="h-3.5 w-3.5" /> YouTube Studio
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-[#ff3046]/40 bg-[#ff3046]/10 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          {!authStatus?.connected ? (
            <div className="rounded-xl border border-white/10 bg-black/40 p-6 text-center text-xs text-slate-400">
              Connect your Google account above to inspect today&apos;s meetings,
              YouTube channel telemetry, video ideas, and comment reply drafts.
            </div>
          ) : tab === "calendar" ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                  Today&apos;s Meetings
                </h3>
                <button
                  type="button"
                  onClick={loadCalendar}
                  className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingCal ? "animate-spin" : ""}`}
                  />{" "}
                  Refresh
                </button>
              </div>

              {loadingCal ? (
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading today&apos;s schedule...
                </div>
              ) : events.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-black/40 p-4 text-xs text-slate-400">
                  No meetings scheduled for today, Boss.
                </div>
              ) : (
                <div className="space-y-2">
                  {events.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-black/50 p-3.5"
                    >
                      <div>
                        <p className="text-sm font-medium text-white">
                          {ev.summary}
                        </p>
                        <p className="text-xs font-mono text-cyan-300/80">
                          {new Date(ev.start).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}{" "}
                          –{" "}
                          {new Date(ev.end).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                      {ev.htmlLink && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-slate-400 hover:text-cyan-300"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Quick Create Event */}
              <form
                onSubmit={handleCreateEvent}
                className="rounded-xl border border-white/10 bg-black/45 p-4 space-y-3"
              >
                <p className="text-xs font-mono uppercase tracking-wider text-slate-300">
                  Quick Schedule Event (or tell Ultron by voice)
                </p>
                <input
                  type="text"
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder="Event title (e.g. Sync with Design Team)"
                  className="w-full rounded-lg border border-white/10 bg-black/60 px-3 py-2 text-xs text-white focus:border-cyan-400/50 focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={evDate}
                    onChange={(e) => setEvDate(e.target.value)}
                    className="rounded-lg border border-white/10 bg-black/60 px-3 py-2 text-xs text-white focus:outline-none"
                  />
                  <input
                    type="time"
                    value={evTime}
                    onChange={(e) => setEvTime(e.target.value)}
                    className="rounded-lg border border-white/10 bg-black/60 px-3 py-2 text-xs text-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creatingEv}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50 cursor-pointer"
                >
                  {creatingEv ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Create Calendar Event
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#ff3046]">
                  Channel Telemetry
                </h3>
                <button
                  type="button"
                  onClick={loadYouTube}
                  className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingYt ? "animate-spin" : ""}`}
                  />{" "}
                  Refresh
                </button>
              </div>

              {loadingYt ? (
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading YouTube channel...
                </div>
              ) : yt?.channel ? (
                <>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-white/10 bg-black/50 p-3">
                      <p className="text-[10px] font-mono uppercase text-slate-400">
                        Subscribers
                      </p>
                      <p className="mt-1 text-base font-bold text-white">
                        {Number(yt.channel.subscriberCount).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-black/50 p-3">
                      <p className="text-[10px] font-mono uppercase text-slate-400">
                        Total Views
                      </p>
                      <p className="mt-1 text-base font-bold text-cyan-300">
                        {Number(yt.channel.viewCount).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-black/50 p-3">
                      <p className="text-[10px] font-mono uppercase text-slate-400">
                        Videos
                      </p>
                      <p className="mt-1 text-base font-bold text-[#ff3046]">
                        {Number(yt.channel.videoCount).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {/* Latest Videos */}
                  <div>
                    <h4 className="mb-2 text-xs font-mono uppercase tracking-wider text-slate-400">
                      Latest Videos
                    </h4>
                    <div className="space-y-2">
                      {yt.videos.slice(0, 4).map((v) => (
                        <div
                          key={v.id}
                          className="rounded-xl border border-white/10 bg-black/45 p-3"
                        >
                          <p className="text-xs font-medium text-white">
                            {v.title}
                          </p>
                          <p className="mt-1 text-[11px] font-mono text-slate-400">
                            {Number(v.viewCount).toLocaleString()} views •{" "}
                            {Number(v.likeCount).toLocaleString()} likes •{" "}
                            {Number(v.commentCount).toLocaleString()} comments
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* AI Ideas & Draft Replies */}
                  <button
                    type="button"
                    disabled={loadingIdeas}
                    onClick={handleGenerateIdeas}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#ff3046] to-[#c81834] py-2.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(255,48,70,0.3)] hover:brightness-110 disabled:opacity-50 cursor-pointer"
                  >
                    {loadingIdeas ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Generating Ideas &amp; Drafts...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" /> Suggest Video Ideas &amp; Draft Comment Replies
                      </>
                    )}
                  </button>

                  {ideas.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                        Suggested Video Ideas &amp; Titles
                      </h4>
                      {ideas.map((idea, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-cyan-400/25 bg-cyan-950/20 p-3 space-y-1"
                        >
                          <p className="text-xs font-semibold text-white">
                            {idea.title}
                          </p>
                          <p className="text-[11px] text-cyan-200">
                            Hook: {idea.hook}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {idea.angle}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {draftReplies.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-mono uppercase tracking-wider text-[#ff3046]">
                        Draft Comment Replies (Approval Required)
                      </h4>
                      {draftReplies.map((draft, idx) => (
                        <div
                          key={draft.commentId}
                          className="rounded-xl border border-white/10 bg-black/55 p-3 space-y-2"
                        >
                          <p className="text-[11px] text-slate-400">
                            <strong className="text-slate-200">
                              {draft.authorName}
                            </strong>{" "}
                            on <em>{draft.videoTitle}</em>: &ldquo;{draft.originalComment}&rdquo;
                          </p>
                          <textarea
                            rows={2}
                            value={draft.draftReply}
                            onChange={(e) =>
                              setDraftReplies((prev) =>
                                prev.map((d, i) =>
                                  i === idx
                                    ? { ...d, draftReply: e.target.value }
                                    : d
                                )
                              )
                            }
                            className="w-full rounded-lg border border-white/10 bg-black/60 p-2 text-xs text-white focus:border-cyan-400/50 focus:outline-none"
                          />
                          {draft.errorMessage && (
                            <p className="text-[11px] text-amber-300">
                              {draft.errorMessage}
                            </p>
                          )}
                          <div className="flex items-center justify-end gap-2">
                            {draft.status === "needs_scope" && (
                              <a
                                href="/api/auth/google?mode=youtube_write"
                                className="rounded-lg border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-[11px] text-amber-200"
                              >
                                Grant YouTube Reply Scope
                              </a>
                            )}
                            {draft.status === "posted" ? (
                              <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                                <Check className="h-3.5 w-3.5" /> Posted
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleApproveReply(idx)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#ff3046] px-3 py-1.5 text-[11px] font-semibold text-white hover:brightness-110 cursor-pointer"
                              >
                                <Send className="h-3 w-3" /> Approve &amp; Post
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-white/10 bg-black/40 p-4 text-xs text-slate-400">
                  No YouTube channel detected on this Google account.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
