// Remembers answers to common, impersonal one-off questions so the free AI limits last longer.
// Only plain general questions with no personal context are ever cached.
import { sql } from "kysely";
import { db } from "./db";

const TTL_DAYS = 7;
const PERSONAL = /\b(my|me|mine|myself|i|i'm|i've|we|our|us|you|your|today|tonight|tomorrow|yesterday|now|latest|current|currently|recent|news|price|weather|time|date|score|continue|above|previous|that|this|it|them)\b/i;

type Eligible = {
  messages: { role: string; content: string; attachments?: unknown[] }[];
  quickAction?: string;
  webSearch: boolean;
  mode: string;
  profile: { name?: string; instructions?: string; persona?: string; style: string; memories: string[]; project?: string; notebooks?: string };
};

/** Anything that depends on the clock or on live facts must never be served from the shared cache. */
const TIMELY = /\b(time|date|today|tonight|tomorrow|yesterday|now|current|currently|latest|recent|this (week|month|year|morning|evening)|year|clock|day is it|weather|score|price|rate|news|trending|o'clock)\b/i;

export function cacheKeyFor(input: Eligible, task: string): string | null {
  if (input.messages.length !== 1) return null;
  const m = input.messages[0];
  if (m.role !== "user" || (m.attachments?.length ?? 0) > 0) return null;
  if (input.quickAction || input.webSearch || input.mode !== "fast" || task !== "general") return null;
  const p = input.profile;
  if (p.name || p.instructions || p.project || p.notebooks || p.memories.length > 0) return null;
  if (p.persona && p.persona !== "default") return null;
  const text = m.content.trim().toLowerCase().replace(/\s+/g, " ");
  if (text.length < 12 || text.length > 160 || PERSONAL.test(text) || TIMELY.test(text) || /[0-9]{4,}|```|https?:/.test(text)) return null;
  return `${p.style}|${text}`;
}

async function hash(key: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function ensure() {
  await sql`create table if not exists reply_cache (
    key text primary key, text text not null, hits integer not null default 0, created_at timestamptz not null default now()
  )`.execute(db);
}

export async function getCached(key: string): Promise<string | null> {
  try {
    const k = await hash(key);
    const r = await sql<{ text: string }>`
      update reply_cache set hits = hits + 1 where key = ${k} and created_at > now() - ${`${TTL_DAYS} days`}::interval returning text`.execute(db);
    return r.rows[0]?.text ?? null;
  } catch {
    try {
      await ensure();
    } catch {
      // ignore
    }
    return null;
  }
}

export async function putCached(key: string, text: string): Promise<void> {
  if (text.length < 30 || text.length > 6000) return;
  try {
    await ensure();
    const k = await hash(key);
    await sql`insert into reply_cache (key, text) values (${k}, ${text})
      on conflict (key) do update set text = excluded.text, created_at = now()`.execute(db);
    await sql`delete from reply_cache where created_at < now() - interval '14 days'`.execute(db);
  } catch (err) {
    console.error("reply cache save failed", err);
  }
}

export function cachedResponse(text: string): Response {
  const enc = new TextEncoder();
  const lines = [{ type: "mode", mode: "fast" }, { type: "status", status: "writing" }, { type: "delta", text }, { type: "done" }];
  return new Response(enc.encode(lines.map((l) => JSON.stringify(l)).join("\n") + "\n"), {
    headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" },
  });
}

/** Passes the stream through untouched while collecting the text; saves it (before the stream closes) when the reply was a clean plain answer. */
export function captureForCache(response: Response, key: string): Response {
  if (!response.body) return response;
  let text = "";
  let clean = true;
  let finished = false;
  let buf = "";
  const dec = new TextDecoder();
  const handleLine = (raw: string) => {
    const line = raw.trim();
    if (!line) return;
    try {
      const ev = JSON.parse(line);
      if (ev.type === "delta") text += ev.text;
      else if (ev.type === "done") finished = !ev.incomplete;
      else if (ev.type === "status" && ev.status !== "writing") clean = false;
      else if (["error", "sources", "image", "memory"].includes(ev.type)) clean = false;
    } catch {
      clean = false;
    }
  };
  const ts = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      controller.enqueue(chunk);
      buf += dec.decode(chunk, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        handleLine(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
      }
    },
    async flush() {
      handleLine(buf);
      if (clean && finished) await putCached(key, text.trim());
    },
  });
  return new Response(response.body.pipeThrough(ts), { status: response.status, headers: response.headers });
}
