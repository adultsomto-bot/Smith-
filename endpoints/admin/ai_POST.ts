import { logAudit } from "../../helpers/adminAudit";
import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getServerUserSession, AccountSuspendedError } from "../../helpers/getServerUserSession";
import { findProvider, getAiStatus, getRoutingMode, setAiSetting, testAllModels, testProvider } from "../../helpers/aiRouter";
import { schema, type AiAnalytics } from "./ai_POST.schema";

const json = (body: unknown, status = 200) =>
  new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Owner-only: manage AI providers and models, run real connection tests and read real usage numbers.
export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin") return json({ message: "Admins only." }, 403);

    const input = schema.parse(superjson.parse(await request.text()));

    if (input.op === "status") return json(await getAiStatus());

    if (input.op === "testAll") {
      const rows = await testAllModels();
      await logAudit(user, "AI models tested", `${rows.filter((r) => r.ok).length}/${rows.length} working`);
      return json({ rows });
    }
    if (input.op === "getMode") return json({ mode: await getRoutingMode() });
    if (input.op === "setMode") {
      await setAiSetting("ai.mode", input.mode);
      await logAudit(user, "AI routing mode changed", input.mode);
      return json({ ok: true });
    }

    if (input.op === "analytics") {
      const since = new Date(Date.now() - input.days * 86_400_000);
      const parts = [sql`created_at >= ${since}`, sql`routing <> 'test'`];
      if (input.provider) parts.push(sql`provider = ${input.provider}`);
      if (input.model) parts.push(sql`model = ${input.model}`);
      if (input.task) parts.push(sql`task = ${input.task}`);
      const where = sql.join(parts, sql` and `);
      const d1 = new Date(Date.now() - 86_400_000);
      const d7 = new Date(Date.now() - 7 * 86_400_000);
      const d30 = new Date(Date.now() - 30 * 86_400_000);

      const [totals, periods, byProvider, byModel, byTask, daily] = await Promise.all([
        sql<{ calls: number; ok: number; failed: number; ratelimited: number; fallbacks: number; avgms: number }>`
          select count(*)::int as calls,
            count(*) filter (where ok)::int as ok,
            count(*) filter (where not ok)::int as failed,
            count(*) filter (where error_kind = 'rate_limit')::int as ratelimited,
            count(*) filter (where fallback)::int as fallbacks,
            coalesce(avg(latency_ms) filter (where ok), 0)::int as avgms
          from ai_events where ${where}`.execute(db),
        sql<{ today: number; d7: number; d30: number }>`
          select count(*) filter (where created_at >= ${d1})::int as today,
            count(*) filter (where created_at >= ${d7})::int as d7,
            count(*)::int as d30
          from ai_events where created_at >= ${d30} and routing <> 'test'`.execute(db),
        sql<{ provider: string; calls: number; ok: number; avgms: number }>`
          select provider, count(*)::int as calls, count(*) filter (where ok)::int as ok,
            coalesce(avg(latency_ms) filter (where ok), 0)::int as avgms
          from ai_events where ${where} group by provider order by calls desc`.execute(db),
        sql<{ provider: string; model: string; calls: number; ok: number; avgms: number }>`
          select provider, model, count(*)::int as calls, count(*) filter (where ok)::int as ok,
            coalesce(avg(latency_ms) filter (where ok), 0)::int as avgms
          from ai_events where ${where} group by provider, model order by calls desc limit 20`.execute(db),
        sql<{ task: string; calls: number }>`
          select task, count(*)::int as calls from ai_events where ${where} group by task order by calls desc`.execute(db),
        sql<{ day: string; calls: number; failed: number }>`
          select to_char(created_at at time zone 'UTC', 'YYYY-MM-DD') as day, count(*)::int as calls,
            count(*) filter (where not ok)::int as failed
          from ai_events where ${where} group by 1 order by 1`.execute(db),
      ]);

      const t = totals.rows[0];
      const result: AiAnalytics = {
        totals: { calls: t?.calls ?? 0, ok: t?.ok ?? 0, failed: t?.failed ?? 0, rateLimited: t?.ratelimited ?? 0, fallbacks: t?.fallbacks ?? 0, avgMs: t?.avgms ?? 0 },
        periods: periods.rows[0] ?? { today: 0, d7: 0, d30: 0 },
        byProvider: byProvider.rows.map((r) => ({ provider: r.provider, calls: r.calls, ok: r.ok, avgMs: r.avgms })),
        byModel: byModel.rows.map((r) => ({ provider: r.provider, model: r.model, calls: r.calls, ok: r.ok, avgMs: r.avgms })),
        byTask: byTask.rows,
        daily: daily.rows,
      };
      return json(result);
    }

    const p = findProvider(input.provider);
    if (!p) return json({ message: "Unknown provider." }, 400);

    if (input.op === "test") return json(await testProvider(p.id, input.model));

    if (input.op === "toggleProvider") {
      await setAiSetting(`ai.p.${p.id}.enabled`, String(input.enabled));
      await logAudit(user, input.enabled ? "AI provider on" : "AI provider off", p.id);
    } else if (input.op === "toggleModel") {
      if (!p.models.some((m) => m.id === input.model)) return json({ message: "Unknown model." }, 400);
      await setAiSetting(`ai.m.${p.id}/${input.model}.enabled`, String(input.enabled));
      await logAudit(user, input.enabled ? "AI model on" : "AI model off", `${p.id}/${input.model}`);
    } else if (input.op === "setPriority") {
      await setAiSetting(`ai.p.${p.id}.priority`, String(input.priority));
      await logAudit(user, "AI priority changed", p.id, String(input.priority));
    }
    return json({ ok: true });
  } catch (err) {
    if (err instanceof AccountSuspendedError) return json({ message: err.message }, 403);
    const message = err instanceof Error ? err.message : "Something went wrong";
    const unauthorized = /sign in|session|auth|unauthor/i.test(message);
    if (!unauthorized) console.error("admin ai failed", err);
    return json({ message: unauthorized ? "Please sign in again." : "That didn't work. Please try again." }, unauthorized ? 401 : 400);
  }
}
