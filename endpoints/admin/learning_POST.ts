import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getEnv } from "../../helpers/env";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { logAudit } from "../../helpers/adminAudit";
import { findImage } from "../../helpers/lessonImages";
import { schema, type LearningOverview } from "./learning_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const has = (n: string) => !!(getEnv(n) ?? "").trim();
// These tables are created on demand, so a missing table just means "nothing yet".
async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try { return await fn(); } catch { return fallback; }
}
const DAY = sql`(date_trunc('day', created_at at time zone 'Africa/Lagos'))`;

export async function handle(request: Request) {
  let admin: { id: number; email: string };
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin") return json({ message: "Admins only." }, 403);
    admin = { id: user.id, email: user.email };
  } catch {
    return json({ message: "Please sign in." }, 401);
  }
  const parsed = schema.safeParse(superjson.parse(await request.text()));
  if (!parsed.success) return json({ message: "Bad request." }, 400);
  const input = parsed.data;
  try {
    if (input.op === "testPicture") {
      const keys = ["GEMINI_API_KEY", ...[2, 3, 4, 5, 6].map((n) => `GEMINI_API_KEY_${n}`)].filter(has).length;
      const figure = await findImage(input.term, "", { verify: true, candidates: 3, fresh: true });
      return json({ figure, checkerKeys: keys });
    }
    if (input.op === "clearPictures") {
      const r = await safe(async () => (input.what === "all" ? await sql`delete from figure_cache` : await sql`delete from figure_cache where not found`).execute(db), null);
      await logAudit(admin, "Picture memory cleared", input.what, null).catch(() => {});
      return json({ removed: Number(r?.numAffectedRows ?? 0) });
    }
    if (input.op === "tidy") {
      // Old records nobody needs: keeps the free database small. Each is a separate step so one missing table does not stop the rest.
      const removed: Record<string, number> = {};
      const run = async (label: string, q: () => Promise<{ numAffectedRows?: bigint }>) => { removed[label] = await safe(async () => Number((await q()).numAffectedRows ?? 0), 0); };
      await run("Visit records older than 90 days", () => sql`delete from app_events where created_at < now() - interval '90 days'`.execute(db));
      await run("AI call records older than 45 days", () => sql`delete from ai_events where created_at < now() - interval '45 days'`.execute(db));
      await run("Learning call counters older than 7 days", () => sql`delete from masterclass_calls where created_at < now() - interval '7 days'`.execute(db));
      await run("Remembered picture misses", () => sql`delete from figure_cache where not found`.execute(db));
      await run("Expired sign-in sessions", () => sql`delete from sessions where expires_at < now()`.execute(db));
      await logAudit(admin, "Old data tidied", JSON.stringify(removed).slice(0, 300), null).catch(() => {});
      return json({ removed });
    }
    if (input.op === "wipeToolData") {
      const r = await sql`delete from user_data where user_id = ${input.userId}`.execute(db);
      await logAudit(admin, "Synced tool data deleted", `user ${input.userId}`, null).catch(() => {});
      return json({ removed: Number(r.numAffectedRows ?? 0) });
    }

    const today = { teach: 0, tutor: 0, write: 0 };
    const days = await safe(async () => {
      const r = await sql<{ day: string; kind: string; n: number }>`
        select to_char(${DAY}, 'YYYY-MM-DD') as day, kind, count(*)::int as n from masterclass_calls
        where created_at > now() - interval '14 days' group by 1, 2 order by 1`.execute(db);
      const map = new Map<string, { day: string; teach: number; tutor: number; write: number }>();
      for (const x of r.rows) {
        const d = map.get(x.day) ?? { day: x.day, teach: 0, tutor: 0, write: 0 };
        if (x.kind === "teach" || x.kind === "tutor" || x.kind === "write") d[x.kind] += x.n;
        map.set(x.day, d);
      }
      return [...map.values()];
    }, [] as LearningOverview["days"]);
    const todayKey = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10); // Lagos is UTC+1
    const t = days.find((d) => d.day === todayKey);
    if (t) Object.assign(today, { teach: t.teach, tutor: t.tutor, write: t.write });

    const topUsers = await safe(async () => (await sql<{ name: string; email: string; n: number }>`
      select u.display_name as name, u.email, count(*)::int as n from masterclass_calls c join users u on u.id = c.user_id
      where c.created_at >= (date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos')
      group by u.id order by n desc limit 8`.execute(db)).rows, [] as LearningOverview["topUsers"]);

    const pics = await safe(async () => (await sql<{ found: number; misses: number }>`
      select count(*) filter (where found)::int as found, count(*) filter (where not found)::int as misses from figure_cache`.execute(db)).rows[0], { found: 0, misses: 0 });

    const picSources = await safe(async () => (await sql<{ name: string; n: number }>`
      select coalesce(nullif(trim(both ' ' from regexp_replace(figure->>'credit', '^.*·', '')), ''), 'Other') as name, count(*)::int as n
      from figure_cache where found group by 1 order by n desc limit 8`.execute(db)).rows, [] as LearningOverview["picSources"]);
    const recentMisses = await safe(async () => (await sql<{ term: string; mins: number }>`
      select term, floor(extract(epoch from (now() - created_at)) / 60)::int as mins from figure_cache where not found order by created_at desc limit 12`.execute(db)).rows.map((x) => ({ term: x.term, minutesAgo: x.mins })), [] as LearningOverview["recentMisses"]);

    const sync = await safe(async () => {
      const tot = (await sql<{ people: number; chars: string }>`select count(distinct user_id)::int as people, coalesce(sum(length(value)),0)::text as chars from user_data`.execute(db)).rows[0];
      const top = (await sql<{ user_id: number; name: string; email: string; chars: string }>`
        select d.user_id, u.display_name as name, u.email, sum(length(d.value))::text as chars from user_data d join users u on u.id = d.user_id
        group by d.user_id, u.display_name, u.email order by sum(length(d.value)) desc limit 6`.execute(db)).rows;
      return { people: tot.people, megabytes: Math.round((Number(tot.chars) / 1_048_576) * 10) / 10, top: top.map((x) => ({ userId: x.user_id, name: x.name, email: x.email, kb: Math.round(Number(x.chars) / 1024) })) };
    }, { people: 0, megabytes: 0, top: [] });

    const out: LearningOverview = {
      today,
      days,
      topUsers,
      pictures: pics,
      picSources,
      recentMisses,
      sources: { gemini: ["GEMINI_API_KEY", ...[2, 3, 4, 5, 6].map((n) => `GEMINI_API_KEY_${n}`)].filter(has).length, unsplash: has("UNSPLASH_ACCESS_KEY"), smithsonian: has("SMITHSONIAN_API_KEY"), pixabay: has("PIXABAY_API_KEY"), pexels: has("PEXELS_API_KEY") },
      sync,
    };
    return json(out);
  } catch (err) {
    console.error("admin learning failed", err);
    return json({ message: "Couldn't load that." }, 500);
  }
}
