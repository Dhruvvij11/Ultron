import type { MemoryCategory, MemoryItem, MemoryUpdateInput } from "./types";

const MEMORIES_STORAGE_KEY = "ultron.memories.v1";
const WATCHLIST_STORAGE_KEY = "ultron.watchlist.v1";
const CHAT_STORAGE_KEY = "ultron.chat.v1";

export const DEFAULT_WATCHLIST = [
  "RELIANCE.NS",
  "TCS.NS",
  "HDFCBANK.NS",
  "NVDA",
  "AAPL",
];

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  identity: "Identity",
  goals: "Goals",
  preferences: "Preferences",
  people: "People",
  tasks: "Tasks",
  meeting: "Meetings",
  watchlist: "Watchlist",
  general: "General",
};

function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `mem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function loadMemories(): MemoryItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MEMORIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMemories(memories: MemoryItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MEMORIES_STORAGE_KEY, JSON.stringify(memories));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWatchlist(): string[] {
  if (typeof window === "undefined") return DEFAULT_WATCHLIST;
  try {
    const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return DEFAULT_WATCHLIST;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((s) => String(s).trim().toUpperCase()).filter(Boolean);
    }
    return DEFAULT_WATCHLIST;
  } catch {
    return DEFAULT_WATCHLIST;
  }
}

export function saveWatchlist(tickers: string[]): string[] {
  const cleaned = Array.from(
    new Set(
      tickers
        .map((t) => t.trim().toUpperCase())
        .filter((t) => t.length > 0 && t.length <= 20)
    )
  );
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(cleaned));
    } catch {
      // Ignore storage quota errors
    }
  }
  return cleaned;
}

export function loadStoredChat<T>(): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredChat<T>(messages: T[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      CHAT_STORAGE_KEY,
      JSON.stringify(messages.slice(-50))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenSet(text: string): Set<string> {
  return new Set(
    normalizeText(text)
      .split(" ")
      .filter((t) => t.length > 2)
  );
}

/**
 * Merges incoming memory updates into existing memories while deduplicating
 * identical or near-identical entries.
 */
export function mergeMemories(
  existing: MemoryItem[],
  updates: MemoryUpdateInput[],
  source: MemoryItem["source"] = "chat"
): { next: MemoryItem[]; added: MemoryItem[] } {
  const now = new Date().toISOString();
  const next = [...existing];
  const added: MemoryItem[] = [];

  for (const update of updates) {
    const content = update.content?.trim();
    if (!content || content.length < 3) continue;

    const normNew = normalizeText(content);
    const newTokens = tokenSet(content);

    const duplicateIdx = next.findIndex((item) => {
      const normOld = normalizeText(item.content);
      if (normOld === normNew) return true;
      if (normOld.includes(normNew) || normNew.includes(normOld)) return true;

      const oldTokens = tokenSet(item.content);
      if (oldTokens.size === 0 || newTokens.size === 0) return false;
      let overlap = 0;
      for (const t of newTokens) {
        if (oldTokens.has(t)) overlap++;
      }
      const jaccard = overlap / (oldTokens.size + newTokens.size - overlap);
      return item.category === update.category && jaccard >= 0.65;
    });

    if (duplicateIdx >= 0) {
      // Refresh content if the new phrasing is richer
      if (content.length > next[duplicateIdx].content.length) {
        next[duplicateIdx] = {
          ...next[duplicateIdx],
          content,
          importance: update.importance || next[duplicateIdx].importance,
          updatedAt: now,
        };
      }
      continue;
    }

    const item: MemoryItem = {
      id: makeId(),
      content,
      category: update.category || "general",
      importance: update.importance || "normal",
      source,
      createdAt: now,
      updatedAt: now,
    };
    next.unshift(item);
    added.push(item);
  }

  return { next, added };
}

/**
 * Selects the most relevant memories for a given user query.
 * Always prioritizes identity, high-importance facts, and keyword matches.
 */
export function selectRelevantMemories(
  query: string,
  memories: MemoryItem[],
  limit = 16
): MemoryItem[] {
  if (memories.length === 0) return [];
  const qTokens = tokenSet(query);

  const scored = memories.map((mem) => {
    let score = 0;
    if (mem.category === "identity") score += 6;
    if (mem.importance === "high") score += 4;
    if (mem.category === "goals" || mem.category === "preferences") score += 2;

    const mTokens = tokenSet(mem.content);
    for (const token of qTokens) {
      if (mTokens.has(token)) score += 5;
    }
    if (query.toLowerCase().includes(mem.category)) score += 2;

    // Slight recency boost
    const ageHours =
      (Date.now() - new Date(mem.updatedAt).getTime()) / (1000 * 60 * 60);
    if (Number.isFinite(ageHours) && ageHours < 48) score += 1.5;

    return { mem, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.mem);
}
