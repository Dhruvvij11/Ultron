"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  Radio,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import type {
  MeetingSummaryResult,
  MemoryItem,
  MemoryUpdateInput,
} from "@/lib/types";

interface MeetingModeModalProps {
  open: boolean;
  onClose: () => void;
  memories: MemoryItem[];
  speechLang: "en-IN" | "hi-IN";
  onSaveMeetingMemories: (updates: MemoryUpdateInput[]) => number;
  onSpeakText: (text: string) => void;
}

interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export function MeetingModeModal({
  open,
  onClose,
  memories,
  speechLang,
  onSaveMeetingMemories,
  onSpeakText,
}: MeetingModeModalProps) {
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [titleHint, setTitleHint] = useState("");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<MeetingSummaryResult | null>(null);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  const recRef = useRef<SpeechRecLike | null>(null);
  const recordingRef = useRef(recording);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  const stopCapture = () => {
    recordingRef.current = false;
    setRecording(false);
    setInterim("");
    if (recRef.current) {
      try {
        recRef.current.onend = null;
        recRef.current.stop();
      } catch {
        // Ignore
      }
      recRef.current = null;
    }
  };

  useEffect(() => {
    if (open) return;
    recordingRef.current = false;
    if (recRef.current) {
      try {
        recRef.current.onend = null;
        recRef.current.stop();
      } catch {
        // Ignore
      }
      recRef.current = null;
    }
  }, [open]);

  const startCapture = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setError(
        "Live speech capture is not supported in this browser. You can still paste meeting notes below."
      );
      return;
    }

    setError(null);
    setSummary(null);
    setSavedCount(null);

    const launch = () => {
      try {
        const rec = new Ctor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = speechLang;

        rec.onresult = (ev) => {
          let interimChunk = "";
          let finalChunk = "";
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const r = ev.results[i];
            const t = r[0]?.transcript || "";
            if (r.isFinal) finalChunk += t + " ";
            else interimChunk += t;
          }
          if (finalChunk.trim()) {
            setTranscript((prev) =>
              prev ? `${prev.trim()} ${finalChunk.trim()}` : finalChunk.trim()
            );
          }
          setInterim(interimChunk);
        };

        rec.onerror = (ev) => {
          if (ev.error === "not-allowed") {
            setError("Microphone access denied.");
            stopCapture();
          }
        };

        rec.onend = () => {
          if (recordingRef.current) {
            setTimeout(() => {
              if (recordingRef.current) launch();
            }, 250);
          }
        };

        rec.start();
        recRef.current = rec;
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to start meeting listener."
        );
        stopCapture();
      }
    };

    recordingRef.current = true;
    setRecording(true);
    launch();
  };

  const handleSummarize = async () => {
    stopCapture();
    const combined = [transcript.trim(), interim.trim()].filter(Boolean).join(" ");
    if (combined.length < 10) {
      setError("Capture or paste at least a short conversation before summarizing.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/meeting/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: combined,
          memories,
          titleHint: titleHint.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Summarization failed");
      }
      const result = data as MeetingSummaryResult;
      setSummary(result);

      const updates: MemoryUpdateInput[] = [
        {
          content: `[Meeting: ${result.title}] ${result.memorySummary}`,
          category: "meeting",
          importance: "high",
        },
        ...result.actionItems.slice(0, 5).map((item) => ({
          content: `Action Item (${result.title}): ${item.task}${
            item.owner ? ` — Owner: ${item.owner}` : ""
          }${item.due ? ` — Due: ${item.due}` : ""}`,
          category: "tasks" as const,
          importance: "high" as const,
        })),
      ];
      const added = onSaveMeetingMemories(updates);
      setSavedCount(added);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to summarize meeting");
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
  const secs = String(elapsedSec % 60).padStart(2, "0");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6 backdrop-blur-md">
      <div className="glass-panel relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#ff3046]/35">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                recording
                  ? "border-[#ff3046] bg-[#ff3046]/20 text-[#ff3046] animate-pulse"
                  : "border-cyan-400/40 bg-cyan-400/10 text-cyan-300"
              }`}
            >
              <Radio className="h-4 w-4" />
            </span>
            <div>
              <h2 className="hud-font text-sm font-bold tracking-[0.18em] text-white">
                MEETING MODE
              </h2>
              <p className="text-xs text-slate-400">
                Speakerphone listener • Auto-summary &amp; Memory archival
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="rounded-full border border-white/10 bg-black/50 px-3 py-1 font-mono text-xs text-cyan-300">
              {mins}:{secs}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={titleHint}
              onChange={(e) => setTitleHint(e.target.value)}
              placeholder="Optional meeting title (e.g. Client Sync, Content Strategy)"
              className="flex-1 rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
            <button
              type="button"
              onClick={recording ? stopCapture : startCapture}
              className={`flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
                recording
                  ? "bg-[#ff3046] text-white shadow-[0_0_24px_rgba(255,48,70,0.45)]"
                  : "border border-cyan-400/50 bg-cyan-400/15 text-cyan-200 hover:bg-cyan-400/25"
              }`}
            >
              {recording ? (
                <>
                  <MicOff className="h-4 w-4" /> Pause Mic
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" /> Listen to Meeting
                </>
              )}
            </button>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-mono uppercase tracking-wider text-slate-400">
              Live Transcript / Notes
            </label>
            <textarea
              rows={6}
              value={interim ? `${transcript} ${interim}`.trim() : transcript}
              onChange={(e) => {
                setInterim("");
                setTranscript(e.target.value);
              }}
              placeholder="Put your call on speaker and tap 'Listen to Meeting', or paste meeting notes here..."
              className="w-full rounded-xl border border-white/10 bg-black/60 p-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#ff3046]/60 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-[#ff3046]/40 bg-[#ff3046]/10 px-4 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          {summary && (
            <div className="space-y-3 rounded-xl border border-cyan-400/30 bg-cyan-950/20 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-white">
                    {summary.title}
                  </h3>
                  {savedCount !== null && (
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Saved summary &amp; action items to Memory ({savedCount} new entries)
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSpeakText(
                      `Boss, here is the summary for ${summary.title}. ${summary.summary}`
                    )
                  }
                  className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-cyan-200 hover:bg-white/10 cursor-pointer"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Speak
                </button>
              </div>

              <p className="text-sm leading-relaxed text-slate-200">
                {summary.summary}
              </p>

              {summary.keyPoints.length > 0 && (
                <div>
                  <h4 className="text-xs font-mono uppercase tracking-wider text-cyan-300 mb-1">
                    Key Points
                  </h4>
                  <ul className="list-disc space-y-1 pl-5 text-xs text-slate-300">
                    {summary.keyPoints.map((pt, idx) => (
                      <li key={idx}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {summary.actionItems.length > 0 && (
                <div>
                  <h4 className="text-xs font-mono uppercase tracking-wider text-[#ff3046] mb-1">
                    Action Items
                  </h4>
                  <ul className="space-y-1.5 text-xs text-slate-200">
                    {summary.actionItems.map((item, idx) => (
                      <li
                        key={idx}
                        className="rounded-lg border border-white/10 bg-black/40 px-3 py-2"
                      >
                        <span className="font-medium">{item.task}</span>
                        {(item.owner || item.due) && (
                          <span className="ml-2 text-slate-400">
                            ({[item.owner, item.due].filter(Boolean).join(" • ")})
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-5 py-3.5 bg-black/40">
          <button
            type="button"
            onClick={() => {
              stopCapture();
              setTranscript("");
              setInterim("");
              setSummary(null);
              setElapsedSec(0);
              setSavedCount(null);
            }}
            className="text-xs text-slate-400 hover:text-white cursor-pointer"
          >
            Reset Session
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={handleSummarize}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#ff3046] to-[#d41432] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_24px_rgba(255,48,70,0.4)] hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Summarizing...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" /> End &amp; Save to Memory
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
