import { featureUsage } from "../../helpers/featureUse";
import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getServerUserSession, AccountSuspendedError } from "../../helpers/getServerUserSession";
import { ensureAuditTable, logAudit } from "../../helpers/adminAudit";
import { imageStats, setImageConfig } from "../../helpers/imageGen";
import { getEnv } from "../../helpers/env";
import { schema, type LimitsInfo, type PulseInfo, type AuditRow, type InsightsInfo, type LiveInfo, type SecurityEvents } from "./monitor_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);

const safe = async <T,>(p: Promise<T>, fallback: T): Promise<T> => {
  try {
    return await p;
  } catch {
    return fallback;
  }
};

/** A quick health read: how fast the database answers, what is waiting, and how each AI provider has done in the last hour. */
async function week() {
  const pair = (r: { rows: { a: number; b: number }[] }) => ({ now: r.rows[0]?.a ?? 0, before: r.rows[0]?.b ?? 0 });
  const [nu, au, msg, st, fb, ai, worst] = await Promise.all([
    safe(sql<{ a: number; b: number }>`select count(*) filter (where created_at >= now() - interval '7 days')::int as a, count(*) filter (where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days')::int as b from users`.execute(db), { rows: [] } as any),
    safe(sql<{ a: number; b: number }>`select count(distinct user_id) filter (where created_at >= now() - interval '7 days')::int as a, count(distinct user_id) filter (where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days')::int as b from app_events where user_id is not null and created_at >= now() - interval '14 days'`.execute(db), { rows: [] } as any),
    safe(sql<{ a: number; b: number }>`select count(*) filter (where created_at >= now() - interval '7 days')::int as a, count(*) filter (where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days')::int as b from app_events where kind = 'message' and created_at >= now() - interval '14 days'`.execute(db), { rows: [] } as any),
    safe(sql<{ a: number; b: number }>`select count(*) filter (where created_at >= now() - interval '7 days')::int as a, count(*) filter (where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days')::int as b from study_sessions where created_at >= now() - interval '14 days'`.execute(db), { rows: [] } as any),
    safe(sql<{ up: number; down: number }>`select count(*) filter (where rating = 1)::int as up, count(*) filter (where rating = -1)::int as down from reply_feedback where created_at >= now() - interval '7 days'`.execute(db), { rows: [] } as any),
    safe(sql<{ calls: number; fails: number }>`select count(*)::int as calls, count(*) filter (where not ok)::int as fails from ai_events where created_at >= now() - interval '7 days' and routing <> 'test' and status is not null`.execute(db), { rows: [] } as any),
    safe(sql<{ provider: string; calls: number; fails: number }>`select provider, count(*)::int as calls, count(*) filter (where not ok)::int as fails from ai_events where created_at >= now() - interval '7 days' and routing <> 'test' and status is not null group by provider having count(*) >= 20 order by (count(*) filter (where not ok))::float / count(*) desc limit 1`.execute(db), { rows: [] } as any),
  ]);
  const w = (worst.rows as any[])[0];
  return {
    newUsers: pair(nu as any),
    activeUsers: pair(au as any),
    messages: pair(msg as any),
    studySets: pair(st as any),
    thumbsUp: (fb.rows as any[])[0]?.up ?? 0,
    thumbsDown: (fb.rows as any[])[0]?.down ?? 0,
    aiCalls: (ai.rows as any[])[0]?.calls ?? 0,
    aiFailures: (ai.rows as any[])[0]?.fails ?? 0,
    worstProvider: w && w.fails > 0 ? { provider: w.provider, failRate: Math.round((w.fails / w.calls) * 100), calls: w.calls } : null,
  };
}

async function pulse(): Promise<PulseInfo> {
  const t0 = Date.now();
  await sql`select 1`.execute(db);
  const dbMs = Date.now() - t0;
  const [rem, prov, voice, study] = await Promise.all([
    safe(sql<{ pending: number; overdue: number }>`select count(*)::int as pending, count(*) filter (where due_at < now())::int as overdue from reminders where sent_at is null`.execute(db), { rows: [{ pending: 0, overdue: 0 }] } as any),
    safe(sql<{ provider: string; ok: number; fail: number; avgms: number }>`
      select provider, count(*) filter (where ok)::int as ok, count(*) filter (where not ok)::int as fail,
             coalesce(avg(latency_ms) filter (where ok), 0)::int as avgms
      from ai_events where created_at > now() - interval '1 hour' and routing <> 'test' and status is not null
      group by provider order by count(*) desc`.execute(db), { rows: [] } as any),
    safe(sql<{ avgms: number }>`
      select coalesce(avg(latency_ms) filter (where ok), 0)::int as avgms from ai_events
      where created_at > now() - interval '24 hours' and routing <> 'test' and task = 'voice'`.execute(db), { rows: [{ avgms: 0 }] } as any),
    safe(sql<{ sets: number; players: number; remind: number }>`
      select (select count(*)::int from study_sessions where created_at >= (date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos')) as sets,
             (select count(*)::int from study_progress where last_day >= (now() at time zone 'Africa/Lagos')::date - 1) as players,
             (select count(*)::int from study_progress where remind) as remind`.execute(db), { rows: [{ sets: 0, players: 0, remind: 0 }] } as any),
  ]);
  const providers = (prov.rows as any[]).map((r) => ({ name: String(r.provider), ok: r.ok, fail: r.fail, ms: r.avgms }));
  const slow = providers.filter((p) => p.ok >= 2).sort((a, b) => b.ms - a.ms)[0];
  const vapidInDb = !!(await safe(sql<{ n: number }>`select 1 as n from app_settings where key = 'vapidKeys'`.execute(db), { rows: [] } as any)).rows.length;
  const names = ["GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "JWT_SECRET", "VAPID_PRIVATE_KEY", "TAVILY_API_KEY"];
  return {
    dbMs,
    reminders: { pending: (rem.rows as any[])[0]?.pending ?? 0, overdue: (rem.rows as any[])[0]?.overdue ?? 0 },
    voiceReplyMs: (voice.rows as any[])[0]?.avgms ?? 0,
    study: { setsToday: (study.rows as any[])[0]?.sets ?? 0, activePlayers: (study.rows as any[])[0]?.players ?? 0, remindersOn: (study.rows as any[])[0]?.remind ?? 0 },
    slowestProvider: slow ? { name: slow.name, ms: slow.ms } : null,
    providers,
    // Push keys are made automatically and kept in the database, so they count as set even with no Worker secret.
    secrets: names.map((name) => ({ name, set: !!(getEnv(name) ?? "").trim() || (name === "VAPID_PRIVATE_KEY" && vapidInDb) })),
  };
}

// Rough daily request guides for the free tiers. Providers change these, so they are only a warning light.
const FREE_GUIDE: Record<string, number> = { gemini: 1500, groq: 14400, openrouter: 50, cerebras: 14400, sambanova: 1000, github: 150, cloudflare: 3000 };

/** How much of each free provider's day has been used (Lagos day), so the owner sees a limit coming before people do. */
async function limits(): Promise<LimitsInfo> {
  const startQ = await sql<{ start: Date; mins: number }>`
    select (date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos') as start,
           greatest(0, ceil(extract(epoch from ((date_trunc('day', now() at time zone 'Africa/Lagos') + interval '1 day') at time zone 'Africa/Lagos' - now())) / 60))::int as mins`.execute(db);
  const start = startQ.rows[0].start;
  const r = await sql<{ provider: string; used: number; failed: number }>`
    select provider, count(*)::int as used, count(*) filter (where not ok)::int as failed
    from ai_events where created_at >= ${start} and routing <> 'test' group by provider order by count(*) desc`.execute(db);
  const img = await safe(sql<{ n: number }>`select count(*)::int as n from image_gen where created_at >= ${start}`.execute(db), { rows: [{ n: 0 }] } as any);
  const capRow = await safe(sql<{ value: string }>`select value from app_settings where key = 'image.cap'`.execute(db), { rows: [] } as any);
  const used = (img.rows as any[])[0]?.n ?? 0;
  return {
    resetsInMinutes: startQ.rows[0].mins,
    rows: r.rows.map((x) => ({ provider: x.provider, used: x.used, failed: x.failed, guide: FREE_GUIDE[x.provider] ?? null })),
    images: { used, cap: Number((capRow.rows as any[])[0]?.value) || 60, neuronsGuess: used * 104 },
  };
}

async function live(): Promise<LiveInfo> {
  const day = new Date().toISOString().slice(0, 10);
  const [a, b, c, d, e, f, g, h, i, j] = await Promise.all([
    sql<{ now5: number; h1: number; d1: number }>`
      select count(distinct user_id) filter (where created_at > now() - interval '5 minutes')::int as now5,
             count(distinct user_id) filter (where created_at > now() - interval '1 hour')::int as h1,
             count(distinct user_id) filter (where created_at > now() - interval '24 hours')::int as d1
      from app_events where created_at > now() - interval '24 hours' and user_id is not null`.execute(db),
    sql<{ m1: number; m24: number }>`
      select count(*) filter (where created_at > now() - interval '1 hour')::int as m1, count(*)::int as m24
      from app_events where kind = 'message' and created_at > now() - interval '24 hours'`.execute(db),
    sql<{ s24: number; s7: number; total: number; suspended: number }>`
      select count(*) filter (where created_at > now() - interval '24 hours')::int as s24,
             count(*) filter (where created_at > now() - interval '7 days')::int as s7,
             count(*)::int as total, count(*) filter (where suspended_at is not null)::int as suspended from users`.execute(db),
    sql<{ calls: number; failed: number; avgms: number }>`
      select count(*)::int as calls, count(*) filter (where not ok)::int as failed,
             coalesce(avg(latency_ms) filter (where ok), 0)::int as avgms
      from ai_events where created_at > now() - interval '1 hour' and routing <> 'test'`.execute(db),
    sql<{ mb: number }>`select (pg_database_size(current_database()) / 1048576.0)::float as mb`.execute(db),
    sql<{ name: string; rows: number; mb: number }>`
      select relname as name, n_live_tup::int as rows, (pg_total_relation_size(relid) / 1048576.0)::float as mb
      from pg_stat_user_tables order by pg_total_relation_size(relid) desc limit 8`.execute(db),
    sql<{ hour: Date; messages: number; users: number }>`
      select date_trunc('hour', g) as hour,
        (select count(*)::int from app_events e where e.kind = 'message' and e.created_at >= g and e.created_at < g + interval '1 hour') as messages,
        (select count(distinct user_id)::int from app_events e where e.created_at >= g and e.created_at < g + interval '1 hour') as users
      from generate_series(date_trunc('hour', now()) - interval '23 hours', date_trunc('hour', now()), interval '1 hour') g order by 1`.execute(db),
    sql<{ key: string; value: string }>`select key, value from app_settings where key like ${`tts:${day}:%`}`.execute(db),
    sql<{ entries: number; hits: number }>`select count(*)::int as entries, coalesce(sum(hits), 0)::int as hits from reply_cache`.execute(db).catch(() => ({ rows: [{ entries: 0, hits: 0 }] })),
    sql<{ at: Date; provider: string; model: string; kind: string | null; status: number | null }>`
      select created_at as at, provider, model, error_kind as kind, status from ai_events
      where not ok and routing <> 'test' and created_at > now() - interval '24 hours' order by id desc limit 8`.execute(db),
  ]);
  const backup = await sql<{ at: Date }>`select created_at as at from db_backups order by id desc limit 1`.execute(db).catch(() => ({ rows: [] as { at: Date }[] }));
  const inbox = await sql<{ n: number }>`select count(*)::int as n from support_messages where status = 'new'`.execute(db).catch(() => ({ rows: [{ n: 0 }] }));

  const sp = await sql<{ value: string }>`select value from app_settings where key = 'search.problem'`.execute(db).catch(() => ({ rows: [] as { value: string }[] }));
  const spv = sp.rows[0]?.value ? sp.rows[0].value.split("|") : null;
  const tts = h.rows;
  const val = (k: string) => Number(tts.find((r) => r.key === `tts:${day}:${k}`)?.value ?? 0);
  return {
    at: new Date().toISOString(),
    activeNow: a.rows[0]?.now5 ?? 0,
    active1h: a.rows[0]?.h1 ?? 0,
    active24h: a.rows[0]?.d1 ?? 0,
    messages1h: b.rows[0]?.m1 ?? 0,
    messages24h: b.rows[0]?.m24 ?? 0,
    signups24h: c.rows[0]?.s24 ?? 0,
    signups7d: c.rows[0]?.s7 ?? 0,
    totalUsers: c.rows[0]?.total ?? 0,
    errors1h: d.rows[0]?.failed ?? 0,
    aiCalls1h: d.rows[0]?.calls ?? 0,
    aiAvgMs1h: d.rows[0]?.avgms ?? 0,
    dbMb: Math.round((e.rows[0]?.mb ?? 0) * 10) / 10,
    dbLimitMb: 512,
    tables: f.rows.map((t) => ({ name: t.name, rows: t.rows, mb: Math.round(t.mb * 100) / 100 })),
    hourly: g.rows.map((x) => ({ hour: new Date(x.hour).toISOString(), messages: x.messages, users: x.users })),
    voice: {
      groqToday: val("groq"),
      groqLimit: 85,
      cloudflareNeuronsToday: val("cf"),
      cloudflareLimit: 3500,
      usersToday: tts.filter((r) => /:u\d+$/.test(r.key)).length,
    },
    cache: { entries: i.rows[0]?.entries ?? 0, hits: i.rows[0]?.hits ?? 0 },
    lastBackupAt: iso(backup.rows[0]?.at),
    inboxNew: inbox.rows[0]?.n ?? 0,
    searchProblem: spv ? { at: spv[0], text: spv.slice(1).join("|") } : null,
    suspended: c.rows[0]?.suspended ?? 0,
    problems: j.rows.map((p) => ({ at: new Date(p.at).toISOString(), provider: p.provider, model: p.model, kind: p.kind, status: p.status })),
  };
}

async function insights(): Promise<InsightsInfo> {
  const [top, inactive, never, ret, heavy, modes, actions] = await Promise.all([
    sql<{ id: number; email: string; name: string; messages: number; days: number }>`
      select u.id, u.email, u.display_name as name, count(*)::int as messages, count(distinct date_trunc('day', e.created_at))::int as days
      from app_events e join users u on u.id = e.user_id
      where e.kind = 'message' and e.created_at > now() - interval '7 days'
      group by u.id order by messages desc limit 10`.execute(db),
    sql<{ n: number }>`select count(*)::int as n from users where coalesce(last_seen_at, created_at) < now() - interval '14 days'`.execute(db),
    sql<{ n: number }>`select count(*)::int as n from users where message_count = 0 and created_at < now() - interval '2 days'`.execute(db),
    sql<{ cohort: number; d1: number; d7: number; elig7: number }>`
      with c as (select id, created_at from users where created_at > now() - interval '30 days' and created_at < now() - interval '1 day')
      select (select count(*) from c)::int as cohort,
        (select count(*) from c where exists (select 1 from app_events e where e.user_id = c.id and e.created_at >= c.created_at + interval '20 hours' and e.created_at < c.created_at + interval '48 hours'))::int as d1,
        (select count(*) from c where c.created_at < now() - interval '8 days' and exists (select 1 from app_events e where e.user_id = c.id and e.created_at >= c.created_at + interval '6 days' and e.created_at < c.created_at + interval '9 days'))::int as d7,
        (select count(*) from c where c.created_at < now() - interval '8 days')::int as elig7`.execute(db),
    sql<{ hour: number; messages: number }>`
      select extract(hour from created_at at time zone 'UTC')::int as hour, count(*)::int as messages
      from app_events where kind = 'message' and created_at > now() - interval '14 days' group by 1 order by 1`.execute(db),
    sql<{ mode: string; count: number }>`
      select coalesce(mode, 'unknown') as mode, count(*)::int as count from app_events
      where kind = 'message' and created_at > now() - interval '14 days' group by 1 order by 2 desc`.execute(db),
    sql<{ action: string; count: number }>`
      select action, count(*)::int as count from app_events
      where kind = 'message' and action is not null and created_at > now() - interval '14 days' group by 1 order by 2 desc limit 10`.execute(db),
  ]);
  const r = ret.rows[0];
  return {
    topUsers: top.rows,
    inactive14d: inactive.rows[0]?.n ?? 0,
    neverMessaged: never.rows[0]?.n ?? 0,
    retention: { cohort: r?.cohort ?? 0, day1: r?.d1 ?? 0, day7: r?.d7 ?? 0, eligible7: r?.elig7 ?? 0 },
    heavyDay: heavy.rows,
    modes: modes.rows,
    quickActions: actions.rows,
  };
}

async function security(): Promise<SecurityEvents> {
  const [failed, top, locked, devices, susp, admins, totp] = await Promise.all([
    sql<{ n: number }>`select count(*)::int as n from login_attempts where success = false and attempted_at > now() - interval '24 hours'`.execute(db),
    sql<{ email: string; count: number; lastat: Date }>`
      select lower(email) as email, count(*)::int as count, max(attempted_at) as lastat from login_attempts
      where success = false and attempted_at > now() - interval '24 hours' group by 1 order by 2 desc limit 10`.execute(db),
    sql<{ email: string }>`
      select lower(email) as email from login_attempts where success = false and attempted_at > now() - interval '15 minutes'
      group by 1 having count(*) >= 5`.execute(db),
    sql<{ email: string; ua: string | null; at: Date }>`
      select u.email, d.user_agent as ua, d.first_seen_at as at from login_devices d join users u on u.id = d.user_id
      where d.first_seen_at > now() - interval '7 days' order by d.first_seen_at desc limit 15`.execute(db),
    sql<{ id: number; email: string; at: Date }>`select id, email, suspended_at as at from users where suspended_at is not null order by suspended_at desc limit 20`.execute(db),
    sql<{ id: number; email: string; at: Date | null }>`select id, email, last_login_at as at from users where role = 'admin' order by id`.execute(db),
    sql<{ n: number }>`select count(*)::int as n from app_settings where key like 'totp:%'`.execute(db),
  ]);
  return {
    failed24h: failed.rows[0]?.n ?? 0,
    lockedNow: locked.rows.map((x) => x.email),
    topFailed: top.rows.map((x) => ({ email: x.email, count: x.count, lastAt: new Date(x.lastat).toISOString() })),
    newDevices: devices.rows.map((x) => ({ email: x.email, userAgent: x.ua, firstSeenAt: new Date(x.at).toISOString() })),
    suspended: susp.rows.map((x) => ({ id: x.id, email: x.email, since: new Date(x.at).toISOString() })),
    admins: admins.rows.map((x) => ({ id: x.id, email: x.email, lastLoginAt: iso(x.at) })),
    totpAdmins: totp.rows[0]?.n ?? 0,
  };
}

async function audit(limit: number): Promise<AuditRow[]> {
  await ensureAuditTable();
  const r = await sql<{ id: number; at: Date; admin: string; action: string; target: string | null; detail: string | null }>`
    select id, created_at as at, admin_email as admin, action, target, detail from admin_audit order by id desc limit ${limit}`.execute(db);
  return r.rows.map((x) => ({ ...x, at: new Date(x.at).toISOString() }));
}

const csvCell = (v: unknown) => {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stops spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`;
};

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin") return json({ message: "Admins only." }, 403);
    const input = schema.parse(superjson.parse(await request.text()));
    switch (input.op) {
      case "live":
        return json(await live());
      case "insights":
        return json(await insights());
      case "security":
        return json(await security());
      case "imageGen": {
        if (input.enabled === undefined && input.cap === undefined) return json(await imageStats());
        const out = await setImageConfig({ enabled: input.enabled, cap: input.cap });
        await logAudit(user, "Changed image generation", null, JSON.stringify({ enabled: input.enabled, cap: input.cap }));
        return json(out);
      }
      case "limits":
        return json(await limits());
      case "pulse":
        return json(await pulse());
      case "usage":
        return json(await featureUsage(7));
      case "week":
        return json(await week());
      case "audit":
        return json(await audit(input.limit));
      case "auditCsv": {
        const rows = await audit(300);
        const csv = ["When,Admin,Action,Target,Detail", ...rows.map((r) => [r.at, r.admin, r.action, r.target, r.detail].map(csvCell).join(","))].join("\n");
        return new Response(csv, { headers: { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=smith-audit.csv", "Cache-Control": "no-store" } });
      }
    }
  } catch (err) {
    if (err instanceof AccountSuspendedError) return json({ message: err.message }, 403);
    const message = err instanceof Error ? err.message : "";
    if (/sign in|session|auth|unauthor/i.test(message)) return json({ message: "Please sign in again." }, 401);
    console.error("admin monitor failed", err);
    return json({ message: "Could not load this report. Please try again." }, 400);
  }
}
