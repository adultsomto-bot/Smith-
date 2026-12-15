// Download all chats as one file, and restore them later (or on another phone). Photos and PDFs are left out to keep it small.
import type { Conversation, Message } from "./useSmithStore";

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
  return new Blob([JSON.stringify({ format: FORMAT, version: 1, savedAt: Date.now(), conversations: slim })], { type: "application/json" });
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
