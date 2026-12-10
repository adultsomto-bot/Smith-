import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../helpers/db";
import { getServerUserSession, AccountSuspendedError } from "../helpers/getServerUserSession";
import { schema, type OutputType, type SyncConversation } from "./sync_POST.schema";

/** One small row per person (their chats as JSON). Capped so it can never grow into a hosting cost. */
const MAX_CONVERSATIONS = 80;
const MAX_BYTES = 2_500_000;
const TOMBSTONE_MS = 60 * 24 * 60 * 60 * 1000;
const RATE = { max: 40, windowMs: 60_000 };
const buckets = new Map<number, { count: number; resetAt: number }>();

function limited(userId: number): boolean {
  const now = Date.now();
  if (buckets.size > 500) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  }
  const b = buckets.get(userId);
  if (!b || b.resetAt <= now) {
    buckets.set(userId, { count: 1, resetAt: now + RATE.windowMs });
    return false;
  }
  b.count += 1;
  return b.count > RATE.max;
}

function fail(message: string, status: number) {
  return new Response(superjson.stringify({ error: message }), { status });
}

type State = { conversations: Record<string, SyncConversation>; deleted: Record<string, number> };

function emptyState(): State {
  return { conversations: {}, deleted: {} };
}

async function loadState(userId: number): Promise<State> {
  const row = await db.selectFrom("chatSync").select("data").where("userId", "=", userId).executeTakeFirst();
  const raw = row?.data as Partial<State> | undefined;
  return { conversations: raw?.conversations ?? {}, deleted: raw?.deleted ?? {} };
}

async function saveState(userId: number, state: State) {
  const json = JSON.stringify(state);
  await db
    .insertInto("chatSync")
    .values({ userId, data: sql`${json}::jsonb` as any, updatedAt: sql`now()` as any })
    .onConflict((oc) => oc.column("userId").doUpdateSet({ data: sql`${json}::jsonb` as any, updatedAt: sql`now()` as any }))
    .execute();
}

function trim(state: State) {
  const now = Date.now();
  for (const [id, ts] of Object.entries(state.deleted)) if (now - ts > TOMBSTONE_MS) delete state.deleted[id];
  let list = Object.values(state.conversations).sort((a, b) => b.updatedAt - a.updatedAt);
  if (list.length > MAX_CONVERSATIONS) {
    for (const c of list.slice(MAX_CONVERSATIONS)) delete state.conversations[c.id];
    list = list.slice(0, MAX_CONVERSATIONS);
  }
  // Drop the oldest chats until the whole copy fits.
  while (list.length > 1 && JSON.stringify(state).length > MAX_BYTES) {
    const oldest = list.pop()!;
    delete state.conversations[oldest.id];
  }
}

export async function handle(request: Request) {
  let userId: number;
  try {
    const { user } = await getServerUserSession(request);
    userId = user.id;
  } catch (err) {
    if (err instanceof AccountSuspendedError) return fail(err.message, 403);
    return fail("Please sign in to sync your chats.", 401);
  }
  if (limited(userId)) return fail("Syncing too fast. Try again in a minute.", 429);

  let input;
  try {
    const parsed = schema.safeParse(superjson.parse(await request.text()));
    if (!parsed.success) return fail("Those chats couldn't be saved.", 400);
    input = parsed.data;
  } catch {
    return fail("Those chats couldn't be saved.", 400);
  }

  try {
    if (input.op === "wipe") {
      await db.deleteFrom("chatSync").where("userId", "=", userId).execute();
      return new Response(superjson.stringify({ conversations: [], deleted: {} } satisfies OutputType));
    }

    const state = await loadState(userId);

    if (input.op === "push") {
      for (const c of input.conversations) {
        const tomb = state.deleted[c.id];
        if (tomb && tomb >= c.updatedAt) continue;
        const existing = state.conversations[c.id];
        if (existing && existing.updatedAt > c.updatedAt) continue;
        state.conversations[c.id] = c;
        delete state.deleted[c.id];
      }
      const now = Date.now();
      for (const id of input.deleted) {
        delete state.conversations[id];
        state.deleted[id] = now;
      }
      trim(state);
      await saveState(userId, state);
      return new Response(superjson.stringify({ conversations: [], deleted: {} } satisfies OutputType));
    }

    // pull
    return new Response(
      superjson.stringify({
        conversations: Object.values(state.conversations),
        deleted: state.deleted,
      } satisfies OutputType),
    );
  } catch (err) {
    console.error("sync failed", err);
    return fail("Couldn't sync your chats right now.", 500);
  }
}
