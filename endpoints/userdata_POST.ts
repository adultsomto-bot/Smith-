import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { MAX_TOTAL, isSyncKey } from "../helpers/syncKeys";
import { schema, type Output } from "./userdata_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const buckets = new Map<number, number[]>();
function limited(id: number) {
  const now = Date.now();
  if (buckets.size > 500) buckets.clear();
  const a = (buckets.get(id) ?? []).filter((t) => now - t < 60_000);
  a.push(now);
  buckets.set(id, a);
  return a.length > 30;
}
let ready = false;

/** One row per person per tool. The newest change wins, and each person is capped so it can never grow into a hosting cost. */
export async function handle(request: Request) {
  let uid: number;
  try {
    uid = (await getServerUserSession(request)).user.id;
  } catch {
    return json({ error: "Please sign in." }, 401);
  }
  if (limited(uid)) return json({ error: "Too fast." }, 429);
  const parsed = schema.safeParse(superjson.parse(await request.text()));
  if (!parsed.success) return json({ error: "Bad request." }, 400);
  const input = parsed.data;
  try {
    if (!ready) {
      await sql`create table if not exists user_data (user_id integer not null references users(id) on delete cascade, key text not null, value text not null, updated_at bigint not null, primary key (user_id, key))`.execute(db);
      ready = true;
    }
    if (input.op === "pull") {
      const rows = await sql<{ key: string; value: string; updated_at: string }>`select key, value, updated_at from user_data where user_id = ${uid}`.execute(db);
      return json({ items: rows.rows.map((r) => ({ key: r.key, value: r.value, updatedAt: Number(r.updated_at) })) } satisfies Output);
    }
    const items = input.items.filter((i) => isSyncKey(i.key));
    const used = await sql<{ n: string }>`select coalesce(sum(length(value)), 0)::text as n from user_data where user_id = ${uid}`.execute(db);
    let total = Number(used.rows[0]?.n ?? 0);
    for (const i of items) {
      // Replacing an item frees its old size, so only the growth counts toward the cap.
      const old = await sql<{ n: number }>`select length(value) as n from user_data where user_id = ${uid} and key = ${i.key}`.execute(db);
      const grow = i.value.length - (old.rows[0]?.n ?? 0);
      if (total + grow > MAX_TOTAL) continue;
      await sql`insert into user_data (user_id, key, value, updated_at) values (${uid}, ${i.key}, ${i.value}, ${Math.round(i.updatedAt)})
        on conflict (user_id, key) do update set value = excluded.value, updated_at = excluded.updated_at where user_data.updated_at < excluded.updated_at`.execute(db);
      total += grow;
    }
    return json({ items: [] } satisfies Output);
  } catch (err) {
    console.error("userdata failed", err);
    return json({ error: "Couldn't sync right now." }, 500);
  }
}
