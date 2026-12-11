import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../helpers/db";
import { ensureSchema } from "../helpers/ensureSchema";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { schema, type OutputType } from "./memory_POST.schema";

const MAX_ITEMS = 50;
const MAX_REMOVED = 200;
const key = (t: string) => t.trim().toLowerCase();

/**
 * Keeps each person's saved memories in the cloud so every device they sign in on knows the same things.
 * One merge call: the device sends what it holds, the server merges and answers with the combined list.
 */
export async function handle(request: Request) {
  try {
    let userId: number;
    try {
      userId = (await getServerUserSession(request)).user.id;
    } catch {
      return new Response(superjson.stringify({ error: "Please sign in." }), { status: 401 });
    }
    const input = schema.parse(superjson.parse(await request.text()));
    await ensureSchema();

    const row = await sql<{ items: { id: string; text: string }[]; removed: string[] }>`
      select items, removed from user_memories where user_id = ${userId}`.execute(db);
    const stored = row.rows[0];
    const tombs = new Set<string>((stored?.removed ?? []).map(key));
    for (const r of input.removed) tombs.add(key(r));

    const merged = new Map<string, { id: string; text: string }>();
    for (const it of stored?.items ?? []) if (!tombs.has(key(it.text))) merged.set(key(it.text), { id: it.id, text: it.text });
    for (const it of input.items) {
      const k = key(it.text);
      if (tombs.has(k)) {
        // Deleted somewhere else: only a memory freshly added on this device brings it back.
        if (!it.isNew) continue;
        tombs.delete(k);
      }
      if (!merged.has(k)) merged.set(k, { id: it.id, text: it.text.trim() });
    }
    // A memory the device deleted is gone even if the server still held it.
    for (const r of input.removed) merged.delete(key(r));

    const items = Array.from(merged.values()).slice(0, MAX_ITEMS);
    const removed = Array.from(tombs).slice(-MAX_REMOVED);
    await sql`
      insert into user_memories (user_id, items, removed, updated_at)
      values (${userId}, ${JSON.stringify(items)}::jsonb, ${JSON.stringify(removed)}::jsonb, now())
      on conflict (user_id) do update set items = excluded.items, removed = excluded.removed, updated_at = now()`.execute(db);

    const out: OutputType = { items, removed };
    return new Response(superjson.stringify(out), { headers: { "Content-Type": "application/json" } });
  } catch (err) {
    console.error("memory sync failed", err);
    return new Response(superjson.stringify({ error: "Memory sync failed." }), { status: 400 });
  }
}
