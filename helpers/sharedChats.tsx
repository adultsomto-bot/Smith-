// Read-only public links to one chat. Only the text is stored (no photos or files), and the owner can remove the link.
import { sql } from "kysely";
import { db } from "./db";

export type SharedMessage = { role: "user" | "assistant"; content: string };
export type SharedChat = { code: string; title: string; messages: SharedMessage[]; createdAt: string };

let ready = false;
async function ensure() {
  if (ready) return;
  await sql`create table if not exists shared_chats (
    code text primary key, owner_id integer not null references users(id) on delete cascade,
    title text not null, messages jsonb not null, views integer not null default 0, created_at timestamptz not null default now()
  )`.execute(db);
  await sql`create index if not exists shared_chats_owner_idx on shared_chats (owner_id)`.execute(db);
  ready = true;
}

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => {
  const b = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join("");
};

export function cleanMessages(raw: unknown): SharedMessage[] {
  if (!Array.isArray(raw)) return [];
  const out: SharedMessage[] = [];
  for (const m of raw.slice(0, 120) as { role?: unknown; content?: unknown }[]) {
    if (m?.role !== "user" && m?.role !== "assistant") continue;
    const content = String(m.content ?? "").trim().slice(0, 20_000);
    if (content) out.push({ role: m.role, content });
  }
  return out;
}

export async function createChatShare(userId: number, title: string, messages: unknown): Promise<string> {
  await ensure();
  const clean = cleanMessages(messages);
  if (!clean.length) throw new Error("This chat has no messages to share yet.");
  const json = JSON.stringify(clean);
  if (json.length > 300_000) throw new Error("This chat is too long to share as a link. Share the last part of it instead.");
  const count = await sql<{ n: string }>`select count(*)::text as n from shared_chats where owner_id = ${userId}`.execute(db);
  if (Number(count.rows[0]?.n ?? 0) >= 30) throw new Error("You already have 30 shared links. Remove some first.");
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    const r = await sql`insert into shared_chats (code, owner_id, title, messages) values (${code}, ${userId}, ${title.slice(0, 120) || "Shared chat"}, ${json}::jsonb) on conflict do nothing returning code`.execute(db);
    if (r.rows.length) return code;
  }
  throw new Error("Couldn't make a link. Try again.");
}

export async function getChatShare(code: string): Promise<SharedChat | null> {
  await ensure();
  if (!/^[a-z2-9]{10}$/.test(code)) return null;
  const r = await sql<{ title: string; messages: unknown; created_at: string }>`
    update shared_chats set views = views + 1 where code = ${code} returning title, messages, created_at`.execute(db);
  const row = r.rows[0];
  return row ? { code, title: row.title, messages: cleanMessages(row.messages), createdAt: new Date(row.created_at).toISOString() } : null;
}

export async function removeChatShare(userId: number, code: string): Promise<boolean> {
  await ensure();
  const r = await sql`delete from shared_chats where code = ${code} and owner_id = ${userId}`.execute(db);
  return Number(r.numAffectedRows ?? 0) > 0;
}

export type MyShare = { code: string; title: string; views: number; createdAt: string };
export async function listMyShares(userId: number): Promise<MyShare[]> {
  await ensure();
  const r = await sql<{ code: string; title: string; views: number; created_at: string }>`
    select code, title, views, created_at from shared_chats where owner_id = ${userId} order by created_at desc limit 30`.execute(db);
  return r.rows.map((x) => ({ code: x.code, title: x.title, views: Number(x.views), createdAt: new Date(x.created_at).toISOString() }));
}
