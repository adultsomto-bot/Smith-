// Download all chats as one file, and restore them later (or on another phone). Photos and PDFs are left out to keep it small.
import type { Conversation, Message } from "./useSmithStore";
import { SYNC_KEYS, MAX_VALUE, isSyncKey } from "./syncKeys";

const FORMAT = "smith-chats";

export function buildBackup(conversations: Conversation[]): Blob {
  const slim = conversations.map((c) => ({
    ...c,
    messages: c.messages.map((m) => ({
      ...m,
      images: undefined,
      attachments: m.attachments?.map((a) => ({ id: a.id, name: a.name, kind: a.kind, mime: a.mime, size: a.size, text: a.text })),
    })),
  }));
  // Courses, notes, budget, tasks and the other tool data travel in the same file.
  const tools: Record<string, string> = {};
  for (const k of SYNC_KEYS) {
    try {
      const v = localStorage.getItem(k);
      if (v != null && v.length <= MAX_VALUE) tools[k] = v;
    } catch { /* ignore */ }
  }
  return new Blob([JSON.stringify({ format: FORMAT, version: 2, savedAt: Date.now(), conversations: slim, tools })], { type: "application/json" });
}

/** The tool data inside a backup file (empty for older files). Only known names are accepted. */
export function parseBackupTools(text: string): Record<string, string> {
  try {
    const raw = JSON.parse(text);
    const out: Record<string, string> = {};
    if (raw?.format !== FORMAT || typeof raw.tools !== "object" || !raw.tools) return out;
    for (const [k, v] of Object.entries(raw.tools)) if (isSyncKey(k) && typeof v === "string" && v.length <= MAX_VALUE) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

/** Writes restored tool data to this phone. The caller reloads so every tool page picks it up; it is uploaded to the account on the next sync. */
export function applyBackupTools(tools: Record<string, string>): number {
  let n = 0;
  for (const [k, v] of Object.entries(tools)) {
    try { localStorage.setItem(k, v); n++; } catch { /* storage full */ }
  }
  try { localStorage.removeItem("smith:toolSync:v1"); } catch { /* ignore */ }
  return n;
}

export function downloadBackup(conversations: Conversation[]) {
  const url = URL.createObjectURL(buildBackup(conversations));
  const a = document.createElement("a");
  a.href = url;
  a.download = `smith-chats-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const str = (v: unknown, max: number) => String(v ?? "").slice(0, max);

/** Reads a backup file. Throws a plain-words message when it is not a Smith backup. */
export function parseBackup(text: string): Conversation[] {
  let raw: { format?: string; conversations?: unknown };
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a Smith backup.");
  }
  if (raw?.format !== FORMAT || !Array.isArray(raw.conversations)) throw new Error("That file isn't a Smith backup.");
  const out: Conversation[] = [];
  for (const c of raw.conversations.slice(0, 500) as Partial<Conversation>[]) {
    if (!c || !Array.isArray(c.messages)) continue;
    const messages: Message[] = [];
    for (const m of c.messages.slice(0, 400) as Partial<Message>[]) {
      if (!m || (m.role !== "user" && m.role !== "assistant")) continue;
      messages.push({
        id: str(m.id, 40) || Math.random().toString(36).slice(2),
        role: m.role,
        content: str(m.content, 120_000),
        createdAt: Number(m.createdAt) || Date.now(),
        status: m.status === "streaming" ? "stopped" : m.status,
        sources: Array.isArray(m.sources) ? m.sources.slice(0, 20) : undefined,
        attachments: Array.isArray(m.attachments) ? m.attachments.slice(0, 10) : undefined,
        feedback: m.feedback === "up" || m.feedback === "down" ? m.feedback : undefined,
      });
    }
    out.push({
      id: str(c.id, 40) || Math.random().toString(36).slice(2),
      title: str(c.title, 120) || "Restored chat",
      titled: true,
      pinned: !!c.pinned,
      createdAt: Number(c.createdAt) || Date.now(),
      updatedAt: Number(c.updatedAt) || Date.now(),
      messages,
    });
  }
  if (!out.length) throw new Error("There are no chats in that file.");
  return out;
}
