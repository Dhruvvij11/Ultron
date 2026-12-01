"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CoreState } from "@/lib/types";
import { extractWakeCommand } from "@/lib/voice-utils";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function subscribeNoop() {
  return () => {};
}

function playActivationChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(940, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
    setTimeout(() => ctx.close().catch(() => {}), 350);
  } catch {
    // Ignore audio context autoplay blocks
  }
}

interface UseUltronVoiceOptions {
  onCommand: (transcript: string) => void;
  speechLang: "en-IN" | "hi-IN";
  autoSpeak: boolean;
  isThinking: boolean;
}

export function useUltronVoice({
  onCommand,
  speechLang,
  autoSpeak,
  isThinking,
}: UseUltronVoiceOptions) {
  const speechSupported = useSyncExternalStore(
    subscribeNoop,
    () => Boolean(getSpeechRecognitionCtor()),
    () => false
  );

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [audioLevel, setAudioLevel] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const onCommandRef = useRef(onCommand);
  const activeRecRef = useRef<SpeechRecognitionInstance | null>(null);
  const wakeRecRef = useRef<SpeechRecognitionInstance | null>(null);
  const wakeActiveCommandModeRef = useRef(false);
  const wakeEnabledRef = useRef(wakeWordEnabled);
  const isListeningRef = useRef(isListening);
  const isSpeakingRef = useRef(isSpeaking);
  const isThinkingRef = useRef(isThinking);
  const startWakeListenerRef = useRef<() => void>(() => {});

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const currentObjectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    onCommandRef.current = onCommand;
  }, [onCommand]);

  useEffect(() => {
    wakeEnabledRef.current = wakeWordEnabled;
  }, [wakeWordEnabled]);

  useEffect(() => {
    isListeningRef.current = isListening;
  }, [isListening]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    isThinkingRef.current = isThinking;
  }, [isThinking]);

  const stopAudioVisualLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    if (currentObjectUrlRef.current) {
      URL.revokeObjectURL(currentObjectUrlRef.current);
      currentObjectUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    stopAudioVisualLoop();
    setIsSpeaking(false);
  }, [stopAudioVisualLoop]);

  const stopWakeListener = useCallback(() => {
    if (wakeRecRef.current) {
      try {
        wakeRecRef.current.onend = null;
        wakeRecRef.current.abort();
      } catch {
        // Ignore
      }
      wakeRecRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    if (activeRecRef.current) {
      try {
        activeRecRef.current.onend = null;
        activeRecRef.current.stop();
      } catch {
        // Ignore
      }
      activeRecRef.current = null;
    }
    setIsListening(false);
    setInterimTranscript("");
  }, []);

  // Wake word background listener ("Hey Ultron")
  const startWakeListener = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor || !wakeEnabledRef.current) return;
    if (isListeningRef.current || isSpeakingRef.current || isThinkingRef.current) {
      return;
    }

    stopWakeListener();

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = speechLang;

      rec.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript || "";
          if (!text) continue;

          if (wakeActiveCommandModeRef.current) {
            setInterimTranscript(text);
            if (res.isFinal) {
              wakeActiveCommandModeRef.current = false;
              setIsListening(false);
              setInterimTranscript("");
              const cleaned = text.trim();
              if (cleaned) {
                onCommandRef.current(cleaned);
              }
            }
            continue;
          }

          const { detected, command } = extractWakeCommand(text);
          if (detected) {
            if (res.isFinal && command.length >= 2) {
              setIsListening(false);
              setInterimTranscript("");
              playActivationChime();
              onCommandRef.current(command);
            } else if (res.isFinal) {
              playActivationChime();
              wakeActiveCommandModeRef.current = true;
              setIsListening(true);
              setInterimTranscript("Listening, Boss...");
            }
          }
        }
      };

      rec.onerror = (ev) => {
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          setVoiceError(
            "Microphone permission denied. Allow mic access to use voice & wake phrase."
          );
          setWakeWordEnabled(false);
          stopWakeListener();
        }
      };

      rec.onend = () => {
        wakeRecRef.current = null;
        if (
          wakeEnabledRef.current &&
          !isListeningRef.current &&
          !isSpeakingRef.current &&
          !isThinkingRef.current
        ) {
          setTimeout(() => {
            startWakeListenerRef.current();
          }, 350);
        }
      };

      rec.start();
      wakeRecRef.current = rec;
    } catch {
      // Ignore start errors during rapid state changes
    }
  }, [speechLang, stopWakeListener]);

  useEffect(() => {
    startWakeListenerRef.current = startWakeListener;
  }, [startWakeListener]);

  useEffect(() => {
    if (wakeWordEnabled && !isListening && !isSpeaking && !isThinking) {
      const id = window.setTimeout(() => {
        startWakeListenerRef.current();
      }, 0);
      return () => window.clearTimeout(id);
    }
    if (!wakeWordEnabled) {
      wakeActiveCommandModeRef.current = false;
      stopWakeListener();
    }
    return () => {
      if (!wakeWordEnabled) stopWakeListener();
    };
  }, [
    wakeWordEnabled,
    isListening,
    isSpeaking,
    isThinking,
    stopWakeListener,
  ]);

  // Direct Mic Push/Tap Listening
  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError(
        "Web Speech API is unavailable in this browser. Use Chrome or Edge, or type below."
      );
      return;
    }

    setVoiceError(null);
    stopSpeaking();
    stopWakeListener();
    stopListening();

    try {
      const rec = new Ctor();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = speechLang;

      let finalText = "";

      rec.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript || "";
          if (res.isFinal) {
            finalText += (finalText ? " " : "") + text.trim();
          } else {
            interim += text;
          }
        }
        setInterimTranscript(interim || finalText);
      };

      rec.onerror = (ev) => {
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          setVoiceError("Microphone access denied. Check browser permissions.");
        } else if (ev.error !== "no-speech" && ev.error !== "aborted") {
          setVoiceError(`Voice recognition error: ${ev.error}`);
        }
        setIsListening(false);
        setInterimTranscript("");
      };

      rec.onend = () => {
        activeRecRef.current = null;
        setIsListening(false);
        setInterimTranscript("");
        const submitted = finalText.trim();
        if (submitted) {
          onCommandRef.current(submitted);
        } else if (wakeEnabledRef.current) {
          startWakeListenerRef.current();
        }
      };

      playActivationChime();
      rec.start();
      activeRecRef.current = rec;
      setIsListening(true);
    } catch (err) {
      setVoiceError(
        err instanceof Error ? err.message : "Could not start microphone."
      );
      setIsListening(false);
    }
  }, [speechLang, stopListening, stopSpeaking, stopWakeListener]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  // ElevenLabs streaming TTS with Web Audio level analyzer
  const speak = useCallback(
    async (text: string, force = false) => {
      const clean = text.trim();
      if (!clean || (!autoSpeak && !force)) return;

      stopSpeaking();
      stopWakeListener();
      setIsSpeaking(true);

      const fallbackBrowserTts = () => {
        if (typeof window === "undefined" || !("speechSynthesis" in window)) {
          setIsSpeaking(false);
          return;
        }
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = speechLang;
        utter.rate = 1.03;
        utter.pitch = 0.88;
        let pulsePhase = 0;
        const animateFallback = () => {
          pulsePhase += 0.18;
          setAudioLevel(0.25 + 0.45 * Math.abs(Math.sin(pulsePhase)));
          rafRef.current = requestAnimationFrame(animateFallback);
        };
        utter.onstart = () => {
          rafRef.current = requestAnimationFrame(animateFallback);
        };
        utter.onend = () => {
          stopAudioVisualLoop();
          setIsSpeaking(false);
        };
        utter.onerror = () => {
          stopAudioVisualLoop();
          setIsSpeaking(false);
        };
        window.speechSynthesis.speak(utter);
      };

      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: clean }),
        });

        if (!res.ok || !res.body) {
          const errJson = await res.json().catch(() => null) as {
            error?: string;
          } | null;
          if (errJson?.error) {
            setVoiceError(
              `${errJson.error} (Using browser voice fallback.)`
            );
          }
          fallbackBrowserTts();
          return;
        }

        const audio = new Audio();
        audioRef.current = audio;

        const attachAnalyser = () => {
          try {
            const AudioCtx =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext: typeof AudioContext })
                .webkitAudioContext;
            if (!AudioCtx) return;
            if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
              audioCtxRef.current = new AudioCtx();
            }
            const ctx = audioCtxRef.current;
            if (ctx.state === "suspended") {
              ctx.resume().catch(() => {});
            }
            const source = ctx.createMediaElementSource(audio);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 64;
            source.connect(analyser);
            analyser.connect(ctx.destination);
            const data = new Uint8Array(analyser.frequencyBinCount);

            const tick = () => {
              analyser.getByteFrequencyData(data);
              let sum = 0;
              for (let i = 0; i < data.length; i++) sum += data[i];
              const avg = sum / data.length / 255;
              setAudioLevel(Math.min(1, avg * 1.9));
              rafRef.current = requestAnimationFrame(tick);
            };
            rafRef.current = requestAnimationFrame(tick);
          } catch {
            let t = 0;
            const tick = () => {
              t += 0.2;
              setAudioLevel(0.28 + 0.38 * Math.abs(Math.sin(t)));
              rafRef.current = requestAnimationFrame(tick);
            };
            rafRef.current = requestAnimationFrame(tick);
          }
        };

        const cleanup = () => {
          stopAudioVisualLoop();
          setIsSpeaking(false);
          if (currentObjectUrlRef.current) {
            URL.revokeObjectURL(currentObjectUrlRef.current);
            currentObjectUrlRef.current = null;
          }
        };

        audio.onended = cleanup;
        audio.onerror = cleanup;

        const canStreamMse =
          typeof MediaSource !== "undefined" &&
          MediaSource.isTypeSupported("audio/mpeg");

        if (canStreamMse) {
          const mediaSource = new MediaSource();
          const objectUrl = URL.createObjectURL(mediaSource);
          currentObjectUrlRef.current = objectUrl;
          audio.src = objectUrl;

          await new Promise<void>((resolve) => {
            mediaSource.addEventListener(
              "sourceopen",
              async () => {
                try {
                  const sourceBuffer = mediaSource.addSourceBuffer("audio/mpeg");
                  const reader = res.body!.getReader();
                  const queue: Uint8Array[] = [];
                  let streamDone = false;
                  let playbackStarted = false;

                  const pumpNext = () => {
                    if (sourceBuffer.updating) return;
                    if (queue.length > 0) {
                      const chunk = queue.shift()!;
                      const copy = new Uint8Array(chunk.byteLength);
                      copy.set(chunk);
                      sourceBuffer.appendBuffer(copy);
                      if (!playbackStarted) {
                        playbackStarted = true;
                        attachAnalyser();
                        audio.play().catch(() => {});
                      }
                    } else if (
                      streamDone &&
                      mediaSource.readyState === "open"
                    ) {
                      try {
                        mediaSource.endOfStream();
                      } catch {
                        // Ignore
                      }
                    }
                  };

                  sourceBuffer.addEventListener("updateend", pumpNext);

                  while (true) {
                    const { done, value } = await reader.read();
                    if (done) {
                      streamDone = true;
                      pumpNext();
                      break;
                    }
                    if (value && value.byteLength > 0) {
                      queue.push(value);
                      pumpNext();
                    }
                  }
                  resolve();
                } catch {
                  resolve();
                }
              },
              { once: true }
            );
          });
        } else {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          currentObjectUrlRef.current = url;
          audio.src = url;
          attachAnalyser();
          await audio.play().catch(() => {
            cleanup();
          });
        }
      } catch {
        fallbackBrowserTts();
      }
    },
    [
      autoSpeak,
      speechLang,
      stopAudioVisualLoop,
      stopSpeaking,
      stopWakeListener,
    ]
  );

  useEffect(() => {
    if (!isListening || isSpeaking) return;
    let phase = 0;
    const id = setInterval(() => {
      phase += 0.28;
      setAudioLevel(0.25 + 0.25 * Math.abs(Math.sin(phase)));
    }, 60);
    return () => clearInterval(id);
  }, [isListening, isSpeaking]);

  useEffect(() => {
    return () => {
      stopListening();
      stopWakeListener();
      stopSpeaking();
    };
  }, [stopListening, stopWakeListener, stopSpeaking]);

  const coreState: CoreState = isSpeaking
    ? "speaking"
    : isThinking
      ? "thinking"
      : isListening
        ? "listening"
        : wakeWordEnabled
          ? "standby"
          : "idle";

  return {
    speechSupported,
    coreState,
    isListening,
    isSpeaking,
    wakeWordEnabled,
    setWakeWordEnabled,
    interimTranscript,
    audioLevel,
    voiceError,
    setVoiceError,
    startListening,
    stopListening,
    toggleListening,
    speak,
    stopSpeaking,
  };
}
