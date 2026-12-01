"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Brain,
  CalendarCheck,
  Download,
  ExternalLink,
  Loader2,
  Mic,
  MicOff,
  Radio,
  Send,
  ShieldAlert,
  Square,
  Sunrise,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { GoogleHubDrawer } from "@/components/GoogleHubDrawer";
import { MeetingModeModal } from "@/components/MeetingModeModal";
import { MorningBriefModal } from "@/components/MorningBriefModal";
import { UltronCore } from "@/components/UltronCore";
import { useUltronVoice } from "@/hooks/useUltronVoice";
import {
  DEFAULT_WATCHLIST,
  loadMemories,
  loadStoredChat,
  loadWatchlist,
  mergeMemories,
  saveMemories,
  saveStoredChat,
  saveWatchlist,
  selectRelevantMemories,
} from "@/lib/memory-store";
import type {
  ChatMessage,
  DraftYouTubeReply,
  GoogleAuthStatus,
  MemoryItem,
  MemoryUpdateInput,
  PlayMediaAction,
} from "@/lib/types";

interface ServiceStatus {
  geminiConfigured: boolean;
  elevenLabsConfigured: boolean;
  googleOAuthConfigured: boolean;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function makeMsgId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function UltronConsole() {
  const searchParams = useSearchParams();

  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>(DEFAULT_WATCHLIST);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [isThinking, setIsThinking] = useState(false);

  const [speechLang, setSpeechLang] = useState<"en-IN" | "hi-IN">("en-IN");
  const [autoSpeak, setAutoSpeak] = useState(true);

  const [services, setServices] = useState<ServiceStatus | null>(null);
  const [authStatus, setAuthStatus] = useState<GoogleAuthStatus | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const [bannerDismissed, setBannerDismissed] = useState(false);

  const [meetingOpen, setMeetingOpen] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const [googleOpen, setGoogleOpen] = useState(false);
  const [activeMedia, setActiveMedia] = useState<PlayMediaAction | null>(null);

  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const memoriesRef = useRef<MemoryItem[]>(memories);
  const messagesRef = useRef<ChatMessage[]>(messages);

  useEffect(() => {
    memoriesRef.current = memories;
  }, [memories]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Hydrate persisted client memory, watchlist, and recent chat
  useEffect(() => {
    const id = window.setTimeout(() => {
      setMemories(loadMemories());
      setWatchlist(loadWatchlist());
      const stored = loadStoredChat<ChatMessage>();
      if (stored.length > 0) {
        setMessages(stored);
      } else {
        setMessages([
          {
            id: "welcome",
            role: "assistant",
            content:
              'Systems online, Boss. Tap the mic, say "Hey Ultron", or type a command.',
            timestamp: new Date().toISOString(),
          },
        ]);
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (messages.length > 0) {
      saveStoredChat(messages);
    }
  }, [messages]);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setServices(data.services || null);
      setAuthStatus(data.google || null);
    } catch {
      // Ignore transient status fetch failure
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setServices(data.services || null);
        setAuthStatus(data.google || null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const authErrParam = searchParams.get("auth_error");
  const authOkParam = searchParams.get("auth_connected");
  const oauthNotice = authErrParam
    ? authErrParam
    : authOkParam
      ? "Google account linked, Boss. Calendar & YouTube telemetry ready."
      : null;

  // Capture PWA install prompt
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, isThinking]);

  const handleSaveMemories = useCallback(
    (updates: MemoryUpdateInput[], source: MemoryItem["source"] = "chat") => {
      if (!updates.length) return 0;
      const { next, added } = mergeMemories(
        memoriesRef.current,
        updates,
        source
      );
      setMemories(next);
      saveMemories(next);
      return added.length;
    },
    []
  );

  const speakRef = useRef<(text: string, force?: boolean) => Promise<void>>(
    async () => {}
  );

  const sendMessageToUltron = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isThinking) return;

      const userMsg: ChatMessage = {
        id: makeMsgId(),
        role: "user",
        content: text,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setInputText("");
      setIsThinking(true);

      try {
        const relevant = selectRelevantMemories(text, memoriesRef.current, 16);
        const tz =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
        const history = messagesRef.current
          .filter((m) => m.id !== "welcome")
          .slice(-10)
          .map((m) => ({ role: m.role, content: m.content }));

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            history,
            memories: relevant,
            timeZone: tz,
            localNowIso: new Date().toISOString(),
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Ultron brain error");
        }

        const updates: MemoryUpdateInput[] = Array.isArray(data.memoryUpdates)
          ? data.memoryUpdates
          : [];
        let savedLabels: string[] = [];
        if (updates.length > 0) {
          const { next, added } = mergeMemories(
            memoriesRef.current,
            updates,
            "chat"
          );
          setMemories(next);
          saveMemories(next);
          savedLabels = added.map((a) => a.content);
        }

        const assistantMsg: ChatMessage = {
          id: makeMsgId(),
          role: "assistant",
          content: data.reply,
          timestamp: new Date().toISOString(),
          language: data.language,
          savedMemories: savedLabels.length > 0 ? savedLabels : undefined,
          calendarDraft: data.calendarDraft,
          mediaAction: data.mediaAction,
          youtubeIdeas: data.youtubeIdeas,
          youtubeReplyDrafts: data.youtubeReplyDrafts,
        };

        setMessages((prev) => [...prev, assistantMsg]);
        if (data.mediaAction) {
          setActiveMedia(data.mediaAction);
        }
        speakRef.current(data.spokenReply || data.reply, false);
      } catch (err) {
        const errText =
          err instanceof Error
            ? err.message
            : "Network hiccup, Boss. Try that again.";
        const errMsg: ChatMessage = {
          id: makeMsgId(),
          role: "assistant",
          content: `Boss, I hit an error: ${errText}`,
          timestamp: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, errMsg]);
      } finally {
        setIsThinking(false);
      }
    },
    [isThinking]
  );

  const voice = useUltronVoice({
    onCommand: sendMessageToUltron,
    speechLang,
    autoSpeak,
    isThinking,
  });

  useEffect(() => {
    speakRef.current = voice.speak;
  }, [voice.speak]);

  // Spacebar push-to-talk shortcut when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (meetingOpen || briefOpen || googleOpen) return;
      e.preventDefault();
      voice.toggleListening();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [voice, meetingOpen, briefOpen, googleOpen]);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const handleConfirmCalendarDraft = async (msgId: string) => {
    const msg = messages.find((m) => m.id === msgId);
    const draft = msg?.calendarDraft;
    if (!draft) return;

    try {
      const tz =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const res = await fetch("/api/google/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: draft.title,
          startIso: draft.startIso,
          endIso: draft.endIso,
          description: draft.description,
          timeZone: tz,
        }),
      });
      const data = await res.json();
      if (res.status === 403 && data.needsScope === "calendar_write") {
        setBannerMsg(
          "Calendar write permission is required. Click 'Enable Calendar Write' on the draft card."
        );
        return;
      }
      if (!res.ok) throw new Error(data.error || "Failed to create event");

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId && m.calendarDraft
            ? {
                ...m,
                calendarDraft: {
                  ...m.calendarDraft,
                  status: "created",
                  eventLink: data.event?.htmlLink,
                },
              }
            : m
        )
      );
    } catch (err) {
      setBannerMsg(err instanceof Error ? err.message : "Calendar creation failed");
    }
  };

  const handleApproveInlineYouTubeReply = async (
    msgId: string,
    draftIndex: number
  ) => {
    const msg = messages.find((m) => m.id === msgId);
    const draft = msg?.youtubeReplyDrafts?.[draftIndex];
    if (!draft) return;

    try {
      const res = await fetch("/api/google/youtube/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commentId: draft.commentId,
          replyText: draft.draftReply,
        }),
      });
      const data = await res.json();
      const updateDraft = (patch: Partial<DraftYouTubeReply>) => {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== msgId || !m.youtubeReplyDrafts) return m;
            return {
              ...m,
              youtubeReplyDrafts: m.youtubeReplyDrafts.map((d, idx) =>
                idx === draftIndex ? { ...d, ...patch } : d
              ),
            };
          })
        );
      };

      if (res.status === 403 && data.needsScope === "youtube_write") {
        updateDraft({
          status: "needs_scope",
          errorMessage: "Grant YouTube reply permission to post this.",
        });
        return;
      }
      if (!res.ok) throw new Error(data.error || "Reply failed");
      updateDraft({ status: "posted", errorMessage: undefined });
    } catch (err) {
      setBannerMsg(err instanceof Error ? err.message : "Failed to post reply");
    }
  };

  const handleClearChat = () => {
    const fresh: ChatMessage[] = [
      {
        id: makeMsgId(),
        role: "assistant",
        content: "Chat buffer cleared, Boss. My memory vault remains intact.",
        timestamp: new Date().toISOString(),
      },
    ];
    setMessages(fresh);
    saveStoredChat(fresh);
  };

  return (
    <div className="relative flex min-h-screen flex-col">
      {/* Top Futuristic HUD Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#030407]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-[#ff3046]/60 bg-[#ff3046]/15 shadow-[0_0_15px_rgba(255,48,70,0.45)]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff3046]" />
            </div>
            <div>
              <h1 className="hud-font text-base font-extrabold tracking-[0.26em] text-white">
                ULTRON
              </h1>
              <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400">
                <span
                  className={
                    services?.geminiConfigured
                      ? "text-cyan-300"
                      : "text-amber-300"
                  }
                >
                  {services?.geminiConfigured ? "GEMINI FLASH" : "NO GEMINI KEY"}
                </span>
                <span>•</span>
                <span
                  className={
                    services?.elevenLabsConfigured
                      ? "text-[#ff3046]"
                      : "text-slate-400"
                  }
                >
                  {services?.elevenLabsConfigured
                    ? "ELEVENLABS STREAM"
                    : "BROWSER VOICE"}
                </span>
              </div>
            </div>
          </div>

          {/* Action Navigation Pills */}
          <nav className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBriefOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-400/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-400/20 cursor-pointer"
            >
              <Sunrise className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Morning Brief</span>
              <span className="sm:hidden">Brief</span>
            </button>

            <button
              type="button"
              onClick={() => setMeetingOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#ff3046]/45 bg-[#ff3046]/10 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-[#ff3046]/20 cursor-pointer"
            >
              <Radio className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Meeting Mode</span>
              <span className="sm:hidden">Meeting</span>
            </button>

            {authStatus?.configured && !authStatus?.connected && (
              <a
                href="/api/auth/google?mode=readonly"
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ff3046] to-cyan-500 px-3 py-1.5 text-xs font-semibold text-white shadow-[0_0_16px_rgba(255,48,70,0.3)] hover:brightness-110"
              >
                <Video className="h-3.5 w-3.5" />
                <span>Connect Google</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => setGoogleOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                authStatus?.connected
                  ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200"
                  : "border-white/15 bg-white/5 text-slate-200 hover:border-cyan-400/40"
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              <span>{authStatus?.connected ? "Google Live" : "Google Hub"}</span>
            </button>

            <Link
              href="/memory"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200"
            >
              <Brain className="h-3.5 w-3.5 text-cyan-300" />
              <span>Memory ({memories.length})</span>
            </Link>

            {installPrompt && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/50 bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-100 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Install
              </button>
            )}
          </nav>
        </div>
      </header>

      {/* Diagnostic / OAuth Notification Banner */}
      {(voice.voiceError || bannerMsg || (!bannerDismissed && oauthNotice)) && (
        <div className="mx-auto mt-3 w-full max-w-3xl px-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2 text-xs text-amber-100">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-300" />
              <span>{voice.voiceError || bannerMsg || oauthNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setBannerMsg(null);
                setBannerDismissed(true);
                voice.setVoiceError(null);
              }}
              className="text-amber-200/70 hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content Layout: Core + Big Mic + Chat History */}
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 pt-4 pb-6">
        {/* Centre Core Stage */}
        <section className="flex flex-col items-center justify-center py-3 sm:py-5">
          <UltronCore
            state={voice.coreState}
            audioLevel={voice.audioLevel}
            onCoreClick={voice.toggleListening}
            interimTranscript={voice.interimTranscript}
          />

          {/* Big Mic Button & Voice Controls */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => voice.setWakeWordEnabled((v) => !v)}
              disabled={!voice.speechSupported}
              className={`rounded-full border px-3.5 py-2 text-xs font-mono transition cursor-pointer disabled:opacity-40 ${
                voice.wakeWordEnabled
                  ? "border-cyan-400 bg-cyan-400/20 text-cyan-100 shadow-[0_0_18px_rgba(0,229,255,0.3)]"
                  : "border-white/15 bg-white/5 text-slate-300 hover:border-cyan-400/40"
              }`}
              title='Toggle passive "Hey Ultron" wake phrase detection'
            >
              Hey Ultron: {voice.wakeWordEnabled ? "ON" : "OFF"}
            </button>

            {/* Big Center Mic Trigger */}
            <button
              type="button"
              onClick={voice.toggleListening}
              aria-label={voice.isListening ? "Stop listening" : "Talk to Ultron"}
              className={`relative flex h-16 w-16 sm:h-18 sm:w-18 items-center justify-center rounded-full border-2 transition-all duration-200 cursor-pointer ${
                voice.isListening
                  ? "scale-105 border-[#ff3046] bg-[#ff3046] text-white shadow-[0_0_38px_rgba(255,48,70,0.85)]"
                  : "border-[#ff3046]/70 bg-gradient-to-b from-[#ff3046]/25 to-black text-[#ff3046] shadow-[0_0_26px_rgba(255,48,70,0.35)] hover:scale-105 hover:border-[#ff3046] hover:text-white"
              }`}
            >
              {voice.isListening ? (
                <MicOff className="h-7 w-7" />
              ) : (
                <Mic className="h-7 w-7" />
              )}
            </button>

            {voice.isSpeaking ? (
              <button
                type="button"
                onClick={voice.stopSpeaking}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#ff3046] bg-[#ff3046]/20 px-3.5 py-2 text-xs font-mono text-red-100 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" /> Stop Voice
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAutoSpeak((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-mono cursor-pointer ${
                  autoSpeak
                    ? "border-white/20 bg-white/10 text-white"
                    : "border-white/10 bg-black/40 text-slate-400"
                }`}
              >
                {autoSpeak ? (
                  <Volume2 className="h-3.5 w-3.5 text-[#ff3046]" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
                Voice: {autoSpeak ? "ON" : "MUTE"}
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setSpeechLang((l) => (l === "en-IN" ? "hi-IN" : "en-IN"))
              }
              className="rounded-full border border-white/15 bg-white/5 px-3 py-2 text-xs font-mono text-slate-300 hover:border-cyan-400/40 cursor-pointer"
              title="Switch speech recognition accent"
            >
              {speechLang === "en-IN" ? "EN + Hinglish" : "Hindi / Hinglish"}
            </button>
          </div>
        </section>

        {/* Text Command Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessageToUltron(inputText);
          }}
          className="glass-panel mb-4 flex items-center gap-2 rounded-2xl p-2 border border-white/10 focus-within:border-cyan-400/50"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder='Command Ultron... (e.g. "Meeting kal 4 baje set karo" or "What is on my calendar?")'
            className="flex-1 bg-transparent px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isThinking || !inputText.trim()}
            className="flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#ff3046] to-[#c71632] px-4 text-xs font-semibold text-white shadow-[0_0_16px_rgba(255,48,70,0.35)] hover:brightness-110 disabled:opacity-40 cursor-pointer"
          >
            {isThinking ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>

        {/* Embedded YouTube Auto-Player */}
        {activeMedia && (
          <section className="glass-panel mb-4 overflow-hidden rounded-2xl border border-[#ff3046]/40">
            <div className="flex items-center justify-between border-b border-white/10 bg-black/50 px-4 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <Video className="h-4 w-4 shrink-0 text-[#ff3046]" />
                <span className="truncate text-xs font-medium text-white">
                  {activeMedia.title || activeMedia.query}
                </span>
                {activeMedia.channelTitle && (
                  <span className="hidden sm:inline text-[11px] text-slate-400">
                    • {activeMedia.channelTitle}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={activeMedia.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-400/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-400/25"
                >
                  Open in YouTube <ExternalLink className="h-3 w-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setActiveMedia(null)}
                  aria-label="Close player"
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {activeMedia.videoId ? (
              <div className="aspect-video w-full max-h-64 bg-black">
                <iframe
                  key={activeMedia.videoId}
                  src={`https://www.youtube.com/embed/${activeMedia.videoId}?autoplay=1&rel=0`}
                  title={activeMedia.title || "YouTube Player"}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full border-0"
                />
              </div>
            ) : (
              <div className="flex items-center justify-between px-4 py-3 text-xs text-slate-300">
                <span>
                  Connect Google in the top bar to stream songs right inside Ultron, or open YouTube directly:
                </span>
                <a
                  href={activeMedia.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-[#ff3046] px-3 py-1.5 font-semibold text-white"
                >
                  Open YouTube
                </a>
              </div>
            )}
          </section>
        )}

        {/* Chat History Below */}
        <section className="glass-panel flex flex-1 flex-col rounded-2xl border border-white/10 overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 bg-black/35">
            <span className="hud-font text-[11px] font-bold tracking-[0.2em] text-cyan-300">
              COMMS LOG
            </span>
            <button
              type="button"
              onClick={handleClearChat}
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-[#ff3046] cursor-pointer"
            >
              <Trash2 className="h-3 w-3" /> Clear Log
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4 max-h-[380px] sm:max-h-[440px]">
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    isUser ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      isUser
                        ? "border border-cyan-400/35 bg-cyan-500/12 text-cyan-50"
                        : "border border-[#ff3046]/30 bg-black/65 text-slate-100 shadow-[0_0_24px_rgba(255,48,70,0.08)]"
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-4 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                      <span
                        className={isUser ? "text-cyan-300" : "text-[#ff3046]"}
                      >
                        {isUser ? "BOSS" : "ULTRON"}
                      </span>
                      {!isUser && (
                        <button
                          type="button"
                          onClick={() => voice.speak(msg.content, true)}
                          className="inline-flex items-center gap-1 text-slate-400 hover:text-cyan-300 cursor-pointer"
                          title="Speak message"
                        >
                          <Volume2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    <p className="whitespace-pre-wrap">{msg.content}</p>

                    {/* Auto-saved Memory Chips */}
                    {msg.savedMemories && msg.savedMemories.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {msg.savedMemories.map((mem, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] text-cyan-200"
                          >
                            <Brain className="h-3 w-3" /> Saved: {mem}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Calendar Draft / Created Card */}
                    {msg.calendarDraft && (
                      <div className="mt-3 rounded-xl border border-white/10 bg-black/55 p-3 text-xs space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-200">
                            <CalendarCheck className="h-3.5 w-3.5" />
                            {msg.calendarDraft.title}
                          </span>
                          <span className="font-mono text-[10px] uppercase text-slate-400">
                            {msg.calendarDraft.status === "created"
                              ? "SCHEDULED"
                              : "APPROVAL / SCOPE"}
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-slate-400">
                          {new Date(msg.calendarDraft.startIso).toLocaleString()}
                        </p>
                        {msg.calendarDraft.status === "created" &&
                        msg.calendarDraft.eventLink ? (
                          <a
                            href={msg.calendarDraft.eventLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                          >
                            Open in Google Calendar{" "}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <div className="pt-1 flex flex-wrap items-center gap-2">
                            {msg.calendarDraft.errorMessage && (
                              <span className="text-amber-300">
                                {msg.calendarDraft.errorMessage}
                              </span>
                            )}
                            {authStatus?.hasCalendarWrite ? (
                              <button
                                type="button"
                                onClick={() => handleConfirmCalendarDraft(msg.id)}
                                className="rounded-lg bg-cyan-500/20 border border-cyan-400/40 px-3 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/30 cursor-pointer"
                              >
                                Create Event Now
                              </button>
                            ) : (
                              <a
                                href="/api/auth/google?mode=calendar_write"
                                className="rounded-lg bg-cyan-500/20 border border-cyan-400/40 px-3 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/30"
                              >
                                Enable Calendar Write
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Inline YouTube Song/Video Action */}
                    {msg.mediaAction && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ff3046]/35 bg-black/55 p-3 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-white">
                            {msg.mediaAction.title || msg.mediaAction.query}
                          </p>
                          {msg.mediaAction.channelTitle && (
                            <p className="text-[11px] text-slate-400">
                              {msg.mediaAction.channelTitle}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {msg.mediaAction.videoId && (
                            <button
                              type="button"
                              onClick={() => setActiveMedia(msg.mediaAction!)}
                              className="rounded-lg bg-[#ff3046] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                            >
                              Play Here
                            </button>
                          )}
                          <a
                            href={msg.mediaAction.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-400/15 px-2.5 py-1 text-[11px] text-cyan-200"
                          >
                            YouTube <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    )}

                    {/* Inline YouTube Ideas */}
                    {msg.youtubeIdeas && msg.youtubeIdeas.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {msg.youtubeIdeas.map((idea, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-cyan-400/25 bg-cyan-950/20 p-2.5 text-xs"
                          >
                            <p className="font-semibold text-white">
                              {idea.title}
                            </p>
                            <p className="text-[11px] text-cyan-200">
                              Hook: {idea.hook}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Inline YouTube Comment Draft Replies (Requires Approval) */}
                    {msg.youtubeReplyDrafts &&
                      msg.youtubeReplyDrafts.length > 0 && (
                        <div className="mt-3 space-y-2">
                          <p className="text-[10px] font-mono uppercase tracking-wider text-[#ff3046]">
                            Draft Comment Replies (Approve Before Posting)
                          </p>
                          {msg.youtubeReplyDrafts.map((draft, idx) => (
                            <div
                              key={draft.commentId}
                              className="rounded-xl border border-white/10 bg-black/55 p-2.5 text-xs space-y-1.5"
                            >
                              <p className="text-[11px] text-slate-400">
                                {draft.authorName}: &ldquo;{draft.originalComment}&rdquo;
                              </p>
                              <p className="text-slate-100">{draft.draftReply}</p>
                              <div className="flex items-center justify-end gap-2">
                                {draft.status === "needs_scope" && (
                                  <a
                                    href="/api/auth/google?mode=youtube_write"
                                    className="rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-[11px] text-amber-200"
                                  >
                                    Grant YouTube Reply Scope
                                  </a>
                                )}
                                {draft.status === "posted" ? (
                                  <span className="text-[11px] text-emerald-300">
                                    Posted
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleApproveInlineYouTubeReply(
                                        msg.id,
                                        idx
                                      )
                                    }
                                    className="rounded-lg bg-[#ff3046] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                                  >
                                    Approve &amp; Post
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                  </div>
                </div>
              );
            })}

            {isThinking && (
              <div className="flex items-center gap-2 text-xs font-mono text-cyan-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#ff3046]" />
                ULTRON IS PROCESSING...
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
        </section>
      </main>

      {/* Modals & Drawers */}
      <MeetingModeModal
        open={meetingOpen}
        onClose={() => setMeetingOpen(false)}
        memories={memories}
        speechLang={speechLang}
        onSaveMeetingMemories={(updates) =>
          handleSaveMemories(updates, "meeting")
        }
        onSpeakText={(t) => voice.speak(t, true)}
      />

      <MorningBriefModal
        open={briefOpen}
        onClose={() => setBriefOpen(false)}
        watchlist={watchlist}
        onUpdateWatchlist={(tickers) => {
          const saved = saveWatchlist(tickers);
          setWatchlist(saved);
        }}
        memories={memories}
        onSpeakText={(t) => voice.speak(t, true)}
      />

      <GoogleHubDrawer
        open={googleOpen}
        onClose={() => setGoogleOpen(false)}
        authStatus={authStatus}
        memories={memories}
        onRefreshStatus={refreshStatus}
      />
    </div>
  );
}
