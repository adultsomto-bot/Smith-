import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import type { ReliabilityInfo } from "./reliability_POST.schema";

const json = (body: unknown, status = 200) =>
  new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function window(since: Date) {
  const r = await sql<{ attempts: number; failed: number; noanswer: number; p50: number | null; p95: number | null }>`
    select count(*)::int as attempts,
      count(*) filter (where not ok)::int as failed,
      count(*) filter (where provider = 'none')::int as noanswer,
      (percentile_cont(0.5) within group (order by latency_ms) filter (where ok and latency_ms is not null))::float as p50,
      (percentile_cont(0.95) within group (order by latency_ms) filter (where ok and latency_ms is not null))::float as p95
    from ai_events
    where created_at >= ${since} and routing <> 'test' and status is not null`.execute(db);
  const x = r.rows[0];
  return {
    attempts: x?.attempts ?? 0,
    failed: x?.failed ?? 0,
    noAnswer: x?.noanswer ?? 0,
    p50Ms: x?.p50 == null ? null : Math.round(x.p50),
    p95Ms: x?.p95 == null ? null : Math.round(x.p95),
  };
}

/** Failures and slow replies from the AI router's own log, so the owner can see problems building up. */
export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin") return json({ message: "Admins only." }, 403);
  } catch {
    return json({ message: "Please sign in." }, 401);
  }
  try {
    const dayAgo = new Date(Date.now() - 24 * 3600_000);
    const weekAgo = new Date(Date.now() - 7 * 24 * 3600_000);
    const [day, week, hours, kinds, slow, fails] = await Promise.all([
      window(dayAgo),
      window(weekAgo),
      sql<{ hour: Date; attempts: number; failed: number; avgms: number | null }>`
        select date_trunc('hour', created_at) as hour,
          count(*)::int as attempts,
          count(*) filter (where not ok)::int as failed,
          (avg(latency_ms) filter (where ok))::float as avgms
        from ai_events
        where created_at >= ${dayAgo} and routing <> 'test' and status is not null
        group by 1 order by 1`.execute(db),
      sql<{ kind: string | null; n: number }>`
        select coalesce(error_kind, 'unknown') as kind, count(*)::int as n
        from ai_events
        where created_at >= ${weekAgo} and not ok and routing <> 'test' and status is not null
        group by 1 order by n desc limit 8`.execute(db),
      sql<{ provider: string; model: string; task: string; latencyms: number; createdat: Date }>`
        select provider, model, task, latency_ms as latencyms, created_at as createdat
        from ai_events
        where created_at >= ${dayAgo} and ok and latency_ms is not null and routing <> 'test'
        order by latency_ms desc limit 6`.execute(db),
      sql<{ provider: string; model: string; status: number | null; errorkind: string | null; createdat: Date }>`
        select provider, model, status, error_kind as errorkind, created_at as createdat
        from ai_events
        where created_at >= ${weekAgo} and not ok and routing <> 'test' and status is not null
        order by created_at desc limit 8`.execute(db),
    ]);

    const out: ReliabilityInfo = {
      day,
      week,
      hours: hours.rows.map((h) => ({ hour: new Date(h.hour).toISOString(), attempts: h.attempts, failed: h.failed, avgMs: h.avgms == null ? null : Math.round(h.avgms) })),
      errorKinds: kinds.rows.map((k) => ({ kind: k.kind ?? "unknown", count: k.n })),
      slowest: slow.rows.map((r) => ({ provider: r.provider, model: r.model, task: r.task, ms: r.latencyms, at: new Date(r.createdat).toISOString() })),
      recentFailures: fails.rows.map((r) => ({ provider: r.provider, model: r.model, status: r.status, kind: r.errorkind, at: new Date(r.createdat).toISOString() })),
      checkedAt: Date.now(),
    };
    return json(out);
  } catch (err) {
    console.error("reliability report failed", err);
    return json({ message: "Couldn't build the reliability report." }, 500);
  }
}
