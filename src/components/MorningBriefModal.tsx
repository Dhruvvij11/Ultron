"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Sunrise,
  TrendingUp,
  Video,
  Volume2,
  X,
} from "lucide-react";
import type { MemoryItem, MorningBriefResult } from "@/lib/types";

interface MorningBriefModalProps {
  open: boolean;
  onClose: () => void;
  watchlist: string[];
  onUpdateWatchlist: (tickers: string[]) => void;
  memories: MemoryItem[];
  onSpeakText: (text: string) => void;
}

export function MorningBriefModal({
  open,
  onClose,
  watchlist,
  onUpdateWatchlist,
  memories,
  onSpeakText,
}: MorningBriefModalProps) {
  const [tickerInput, setTickerInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [brief, setBrief] = useState<MorningBriefResult | null>(null);

  const handleAddTicker = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tickerInput.trim().toUpperCase();
    if (!cleaned) return;
    if (!watchlist.includes(cleaned)) {
      onUpdateWatchlist([...watchlist, cleaned]);
    }
    setTickerInput("");
  };

  const handleRemoveTicker = (ticker: string) => {
    onUpdateWatchlist(watchlist.filter((t) => t !== ticker));
  };

  const runBrief = async () => {
    setLoading(true);
    setError(null);
    try {
      const tz =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const res = await fetch("/api/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          watchlist,
          memories,
          timeZone: tz,
          localNowIso: new Date().toISOString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate Morning Brief");
      }
      const result = data as MorningBriefResult;
      setBrief(result);
      onSpeakText(result.spokenSummary);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to run Morning Brief"
      );
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6 backdrop-blur-md">
      <div className="glass-panel relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-cyan-400/35">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#ff3046]/50 bg-[#ff3046]/15 text-[#ff3046]">
              <Sunrise className="h-4 w-4" />
            </span>
            <div>
              <h2 className="hud-font text-sm font-bold tracking-[0.18em] text-white">
                MORNING BRIEF
              </h2>
              <p className="text-xs text-slate-400">
                Pre-market watchlist scan • Calendar • YouTube telemetry
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Mandatory Disclaimer */}
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
            <span className="font-medium">
              General info, not investment advice
            </span>
            <span className="text-amber-200/75 hidden sm:inline">
              — Grounded via Gemini Google Search.
            </span>
          </div>

          {/* Watchlist Editor */}
          <div className="rounded-xl border border-white/10 bg-black/45 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                Watchlist Stocks ({watchlist.length})
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {watchlist.map((ticker) => (
                <span
                  key={ticker}
                  className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-xs font-mono text-cyan-100"
                >
                  {ticker}
                  <button
                    type="button"
                    onClick={() => handleRemoveTicker(ticker)}
                    aria-label={`Remove ${ticker}`}
                    className="text-cyan-300/70 hover:text-[#ff3046] cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>

            <form onSubmit={handleAddTicker} className="flex gap-2">
              <input
                type="text"
                value={tickerInput}
                onChange={(e) => setTickerInput(e.target.value)}
                placeholder="Add ticker (e.g. INFY.NS, TATAMOTORS.NS, TSLA)"
                className="flex-1 rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
              <button
                type="submit"
                className="flex items-center gap-1 rounded-xl border border-cyan-400/40 bg-cyan-400/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/25 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </form>
          </div>

          {error && (
            <div className="rounded-xl border border-[#ff3046]/40 bg-[#ff3046]/10 px-4 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          {brief && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border border-white/10 bg-black/50 p-4">
                  <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-cyan-300 mb-1.5">
                    <Calendar className="h-3.5 w-3.5" /> Today&apos;s Calendar
                  </div>
                  <p className="text-xs leading-relaxed text-slate-200">
                    {brief.calendarSummary}
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/50 p-4">
                  <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#ff3046] mb-1.5">
                    <Video className="h-3.5 w-3.5" /> YouTube Pulse
                  </div>
                  <p className="text-xs leading-relaxed text-slate-200">
                    {brief.youtubeSummary}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-cyan-400/25 bg-black/55 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-cyan-300">
                    <TrendingUp className="h-3.5 w-3.5" /> Market &amp; Watchlist Scan
                  </div>
                  <button
                    type="button"
                    onClick={() => onSpeakText(brief.spokenSummary)}
                    className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-cyan-200 hover:bg-white/10 cursor-pointer"
                  >
                    <Volume2 className="h-3.5 w-3.5" /> Replay Voice
                  </button>
                </div>
                <div className="whitespace-pre-wrap text-xs sm:text-sm leading-relaxed text-slate-200">
                  {brief.marketBrief}
                </div>
                <p className="pt-1 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  {brief.disclaimer}
                </p>
              </div>

              {brief.sources.length > 0 && (
                <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
                  <p className="mb-2 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Grounded Search Sources
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {brief.sources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-cyan-200 hover:border-cyan-400/50"
                      >
                        <span className="max-w-[180px] truncate">
                          {src.title}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-5 py-3.5 bg-black/40">
          <span className="text-[11px] text-slate-400">
            General info, not investment advice
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={runBrief}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-[#ff3046] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_24px_rgba(0,229,255,0.3)] hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Scanning Markets...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" />{" "}
                {brief ? "Refresh Brief" : "Run Morning Brief"}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
