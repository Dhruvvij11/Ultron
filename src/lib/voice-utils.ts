export function extractWakeCommand(transcript: string): {
  detected: boolean;
  command: string;
} {
  const clean = transcript.trim();
  const match = clean.match(/\b(?:hey|ok|okay|hi)?\s*ultron\b[\s,:-]*(.*)/i);
  if (!match) {
    return { detected: false, command: "" };
  }
  return {
    detected: true,
    command: (match[1] || "").trim(),
  };
}
