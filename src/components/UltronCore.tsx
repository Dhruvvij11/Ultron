"use client";

import React from "react";
import type { CoreState } from "@/lib/types";

interface UltronCoreProps {
  state: CoreState;
  audioLevel: number; // 0..1
  onCoreClick?: () => void;
  interimTranscript?: string;
}

const STATE_LABELS: Record<CoreState, { label: string; sub: string; color: string }> = {
  idle: {
    label: "CORE ONLINE",
    sub: "TAP MIC OR TYPE COMMAND",
    color: "text-cyan-300",
  },
  standby: {
    label: "WAKE STANDBY",
    sub: 'SAY "HEY ULTRON"',
    color: "text-cyan-300",
  },
  listening: {
    label: "LISTENING",
    sub: "ENGLISH + HINGLISH ACTIVE",
    color: "text-[#ff3046]",
  },
  thinking: {
    label: "ANALYZING",
    sub: "GEMINI 3.8 FLASH",
    color: "text-cyan-300",
  },
  speaking: {
    label: "TRANSMITTING",
    sub: "ELEVENLABS VOICE STREAM",
    color: "text-[#ff3046]",
  },
};

const BAR_COUNT = 36;

export function UltronCore({
  state,
  audioLevel,
  onCoreClick,
  interimTranscript,
}: UltronCoreProps) {
  const level = Math.max(0, Math.min(1, audioLevel));
  const isListening = state === "listening";
  const isSpeaking = state === "speaking";
  const isThinking = state === "thinking";
  const isStandby = state === "standby";

  const coreScale = isSpeaking
    ? 1 + level * 0.24
    : isListening
      ? 1.07 + level * 0.14
      : isThinking
        ? 1.04
        : 1;

  const glowIntensity = isSpeaking
    ? 48 + level * 65
    : isListening
      ? 55 + level * 40
      : isThinking
        ? 45
        : 32;

  const meta = STATE_LABELS[state];

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      {/* Ambient radial halo */}
      <div
        className="pointer-events-none absolute h-72 w-72 sm:h-88 sm:w-88 rounded-full transition-all duration-150"
        style={{
          background: `radial-gradient(circle, rgba(255,48,70,${
            isListening || isSpeaking ? 0.26 + level * 0.25 : 0.14
          }) 0%, rgba(0,229,255,${
            isThinking || isStandby ? 0.12 : 0.05
          }) 45%, transparent 72%)`,
          transform: `scale(${1 + level * 0.15})`,
        }}
      />

      {/* Interactive Core Container */}
      <button
        type="button"
        onClick={onCoreClick}
        aria-label="Toggle Ultron voice listening"
        className="group relative flex h-56 w-56 sm:h-68 sm:w-68 items-center justify-center rounded-full focus:outline-none cursor-pointer"
      >
        {/* Ripple rings during listening or speaking */}
        {(isListening || isSpeaking) && (
          <>
            <span className="animate-ultron-ripple pointer-events-none absolute inset-3 rounded-full border border-[#ff3046]/55" />
            <span
              className="animate-ultron-ripple pointer-events-none absolute inset-6 rounded-full border border-[#00e5ff]/40"
              style={{ animationDelay: "0.75s" }}
            />
          </>
        )}

        {/* Outer rotating cyan HUD ring */}
        <svg
          viewBox="0 0 260 260"
          className={`pointer-events-none absolute inset-0 h-full w-full ${
            isThinking ? "animate-ultron-spin-fast" : "animate-ultron-spin"
          }`}
        >
          <circle
            cx="130"
            cy="130"
            r="122"
            fill="none"
            stroke="rgba(0, 229, 255, 0.28)"
            strokeWidth="1.25"
            strokeDasharray="18 10 4 10"
          />
          <circle
            cx="130"
            cy="130"
            r="114"
            fill="none"
            stroke="rgba(255, 48, 70, 0.45)"
            strokeWidth="2"
            strokeDasharray="55 25 14 25"
          />
          {/* Cyan cardinal ticks */}
          {[0, 90, 180, 270].map((deg) => (
            <line
              key={deg}
              x1="130"
              y1="4"
              x2="130"
              y2="14"
              stroke="#00e5ff"
              strokeWidth="2"
              transform={`rotate(${deg} 130 130)`}
            />
          ))}
        </svg>

        {/* Counter-rotating segmented crimson ring */}
        <svg
          viewBox="0 0 260 260"
          className="animate-ultron-spin-reverse pointer-events-none absolute inset-0 h-full w-full"
        >
          <circle
            cx="130"
            cy="130"
            r="96"
            fill="none"
            stroke="rgba(255, 48, 70, 0.72)"
            strokeWidth="2.5"
            strokeDasharray="36 16 8 16"
          />
          <circle
            cx="130"
            cy="130"
            r="86"
            fill="none"
            stroke="rgba(0, 229, 255, 0.22)"
            strokeWidth="1"
            strokeDasharray="3 7"
          />
        </svg>

        {/* Reactive radial spectrum bars */}
        <svg
          viewBox="0 0 260 260"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {Array.from({ length: BAR_COUNT }).map((_, i) => {
            const angle = (i / BAR_COUNT) * 360;
            const wave = isSpeaking
              ? 0.35 +
                level *
                  (0.65 + 0.35 * Math.sin(i * 0.9 + level * 14))
              : isListening
                ? 0.28 + 0.4 * Math.abs(Math.sin(i * 0.7 + level * 8))
                : isThinking
                  ? 0.22 + 0.25 * ((i % 3) / 2)
                  : 0.14;
            const barLen = 6 + wave * 18;
            const isCyanAccent = i % 6 === 0;
            return (
              <line
                key={i}
                x1="130"
                y1={64 - barLen}
                x2="130"
                y2="64"
                stroke={isCyanAccent ? "#00e5ff" : "#ff3046"}
                strokeWidth={isCyanAccent ? "2.2" : "1.8"}
                strokeLinecap="round"
                opacity={isSpeaking || isListening ? 0.95 : 0.45}
                transform={`rotate(${angle} 130 130)`}
              />
            );
          })}
        </svg>

        {/* Glowing Red Core Nucleus */}
        <div
          className={`relative flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-full transition-transform duration-100 ${
            state === "idle" || state === "standby"
              ? "animate-ultron-breathe"
              : ""
          }`}
          style={{
            transform: `scale(${coreScale})`,
            background:
              "radial-gradient(circle at 38% 35%, #ff9aa6 0%, #ff3046 42%, #99081b 78%, #2a0208 100%)",
            boxShadow: `0 0 ${glowIntensity}px rgba(255, 48, 70, 0.9), 0 0 ${
              glowIntensity * 1.6
            }px rgba(255, 48, 70, 0.35), inset 0 0 22px rgba(255, 220, 225, 0.55)`,
            border: "1.5px solid rgba(255, 130, 145, 0.75)",
          }}
        >
          {/* Inner cyan precision reticle */}
          <div className="h-14 w-14 rounded-full border border-cyan-300/50 flex items-center justify-center bg-black/25 backdrop-blur-xs">
            <div className="h-5 w-5 rounded-full bg-[#ff3046] shadow-[0_0_16px_#ff3046] ring-2 ring-cyan-300/60" />
          </div>
        </div>
      </button>

      {/* Core Telemetry Status */}
      <div className="mt-2 flex flex-col items-center text-center">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              isListening || isSpeaking
                ? "bg-[#ff3046] shadow-[0_0_10px_#ff3046] animate-pulse"
                : "bg-[#00e5ff] shadow-[0_0_10px_#00e5ff]"
            }`}
          />
          <span
            className={`hud-font text-xs sm:text-sm tracking-[0.24em] font-bold ${meta.color}`}
          >
            {meta.label}
          </span>
        </div>
        <p className="mt-1 text-[11px] font-mono tracking-[0.16em] text-slate-400">
          {meta.sub}
        </p>

        {interimTranscript && (
          <div className="mt-3 max-w-md rounded-full border border-[#ff3046]/40 bg-[#ff3046]/10 px-4 py-1 text-xs text-red-100 backdrop-blur-md">
            “{interimTranscript}”
          </div>
        )}
      </div>
    </div>
  );
}
