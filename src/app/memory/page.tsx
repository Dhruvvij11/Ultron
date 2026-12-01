"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Brain,
  Check,
  Download,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  loadMemories,
  MEMORY_CATEGORY_LABELS,
  saveMemories,
} from "@/lib/memory-store";
import type { MemoryCategory, MemoryItem } from "@/lib/types";

const CATEGORIES: MemoryCategory[] = [
  "identity",
  "goals",
  "preferences",
  "people",
  "tasks",
  "meeting",
  "watchlist",
  "general",
];

export default function MemoryPage() {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [search, setSearch] = useState("");
  const [filterCat, setFilterCat] = useState<MemoryCategory | "all">("all");

  // New memory form
  const [newContent, setNewContent] = useState("");
  const [newCategory, setNewCategory] = useState<MemoryCategory>("identity");
  const [newImportance, setNewImportance] = useState<"high" | "normal">("high");

  // Editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [editCategory, setEditCategory] = useState<MemoryCategory>("general");
  const [editImportance, setEditImportance] = useState<"high" | "normal">(
    "normal"
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      setMemories(loadMemories());
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const persist = (next: MemoryItem[]) => {
    setMemories(next);
    saveMemories(next);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const content = newContent.trim();
    if (!content) return;
    const now = new Date().toISOString();
    const item: MemoryItem = {
      id:
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}`,
      content,
      category: newCategory,
      importance: newImportance,
      source: "manual",
      createdAt: now,
      updatedAt: now,
    };
    persist([item, ...memories]);
    setNewContent("");
  };

  const startEdit = (item: MemoryItem) => {
    setEditingId(item.id);
    setEditContent(item.content);
    setEditCategory(item.category);
    setEditImportance(item.importance);
  };

  const saveEdit = () => {
    if (!editingId || !editContent.trim()) return;
    const now = new Date().toISOString();
    persist(
      memories.map((m) =>
        m.id === editingId
          ? {
              ...m,
              content: editContent.trim(),
              category: editCategory,
              importance: editImportance,
              updatedAt: now,
            }
          : m
      )
    );
    setEditingId(null);
  };

  const handleDelete = (id: string) => {
    persist(memories.filter((m) => m.id !== id));
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(memories, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ultron-memory-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(
          (x): x is MemoryItem =>
            Boolean(x && typeof x.id === "string" && typeof x.content === "string")
        );
        persist(valid);
      }
    } catch {
      // Ignore malformed JSON
    }
    e.target.value = "";
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memories.filter((m) => {
      if (filterCat !== "all" && m.category !== filterCat) return false;
      if (!q) return true;
      return (
        m.content.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [memories, search, filterCat]);

  return (
    <div className="min-h-screen px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-300 hover:border-cyan-400/50 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="hud-font flex items-center gap-2 text-lg font-bold tracking-[0.2em] text-white">
                <Brain className="h-5 w-5 text-[#ff3046]" /> MEMORY VAULT
              </h1>
              <p className="text-xs text-slate-400">
                Relevant facts are sent automatically with every Ultron request.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:border-cyan-400/40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Export
            </button>
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:border-cyan-400/40 cursor-pointer">
              <Upload className="h-3.5 w-3.5" /> Import
              <input
                type="file"
                accept="application/json"
                onChange={handleImport}
                className="hidden"
              />
            </label>
          </div>
        </header>

        {/* Add Memory Card */}
        <form
          onSubmit={handleAdd}
          className="glass-panel rounded-2xl border border-cyan-400/25 p-4 space-y-3"
        >
          <p className="text-xs font-mono uppercase tracking-wider text-cyan-300">
            Add Memory Manually
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="e.g. My name is Dhruv. Goal: hit 100K YouTube subscribers."
              className="flex-1 rounded-xl border border-white/10 bg-black/60 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none"
            />
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
              className="rounded-xl border border-white/10 bg-black/75 px-3 py-2.5 text-xs text-white focus:outline-none"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {MEMORY_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
            <select
              value={newImportance}
              onChange={(e) =>
                setNewImportance(e.target.value as "high" | "normal")
              }
              className="rounded-xl border border-white/10 bg-black/75 px-3 py-2.5 text-xs text-white focus:outline-none"
            >
              <option value="high">Priority</option>
              <option value="normal">Normal</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#ff3046] to-[#d01534] px-4 py-2.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Save
            </button>
          </div>
        </form>

        {/* Search & Category Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search memories..."
              className="w-full rounded-xl border border-white/10 bg-black/55 py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setFilterCat("all")}
              className={`rounded-full px-3 py-1.5 text-xs cursor-pointer ${
                filterCat === "all"
                  ? "bg-cyan-400/20 text-cyan-200 border border-cyan-400/50"
                  : "bg-white/5 text-slate-400 border border-white/10"
              }`}
            >
              All ({memories.length})
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setFilterCat(c)}
                className={`rounded-full px-3 py-1.5 text-xs cursor-pointer ${
                  filterCat === c
                    ? "bg-[#ff3046]/20 text-red-200 border border-[#ff3046]/50"
                    : "bg-white/5 text-slate-400 border border-white/10"
                }`}
              >
                {MEMORY_CATEGORY_LABELS[c]}
              </button>
            ))}
          </div>
        </div>

        {/* Memory List */}
        <div className="space-y-2.5">
          {filtered.length === 0 ? (
            <div className="glass-panel rounded-2xl p-8 text-center text-sm text-slate-400">
              No memories here yet, Boss. Chat with Ultron or add one above.
            </div>
          ) : (
            filtered.map((mem) => {
              const isEditing = editingId === mem.id;
              return (
                <div
                  key={mem.id}
                  className="glass-panel rounded-2xl border border-white/10 p-4 transition hover:border-cyan-400/30"
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <textarea
                        rows={2}
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        className="w-full rounded-xl border border-cyan-400/40 bg-black/70 p-3 text-sm text-white focus:outline-none"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex gap-2">
                          <select
                            value={editCategory}
                            onChange={(e) =>
                              setEditCategory(e.target.value as MemoryCategory)
                            }
                            className="rounded-lg border border-white/10 bg-black/75 px-3 py-1.5 text-xs text-white"
                          >
                            {CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {MEMORY_CATEGORY_LABELS[c]}
                              </option>
                            ))}
                          </select>
                          <select
                            value={editImportance}
                            onChange={(e) =>
                              setEditImportance(
                                e.target.value as "high" | "normal"
                              )
                            }
                            className="rounded-lg border border-white/10 bg-black/75 px-3 py-1.5 text-xs text-white"
                          >
                            <option value="high">Priority</option>
                            <option value="normal">Normal</option>
                          </select>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" /> Cancel
                          </button>
                          <button
                            type="button"
                            onClick={saveEdit}
                            className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/25 border border-cyan-400/50 px-3 py-1.5 text-xs font-semibold text-cyan-100 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" /> Save
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-wider text-cyan-200">
                            {MEMORY_CATEGORY_LABELS[mem.category]}
                          </span>
                          {mem.importance === "high" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#ff3046]/40 bg-[#ff3046]/15 px-2 py-0.5 text-[10px] font-mono text-red-200">
                              <Star className="h-2.5 w-2.5 fill-current" /> PRIORITY
                            </span>
                          )}
                          <span className="text-[10px] font-mono text-slate-500">
                            {mem.source.toUpperCase()} •{" "}
                            {new Date(mem.updatedAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-sm leading-relaxed text-slate-100">
                          {mem.content}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(mem)}
                          aria-label="Edit memory"
                          className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-cyan-300 cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(mem.id)}
                          aria-label="Delete memory"
                          className="rounded-lg p-2 text-slate-400 hover:bg-[#ff3046]/15 hover:text-[#ff3046] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
