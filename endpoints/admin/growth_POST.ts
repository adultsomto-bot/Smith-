import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import type { GrowthInfo } from "./growth_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const LAGOS_DAY = sql`(date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos')`;

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin") return json({ message: "Admins only." }, 403);
  } catch {
    return json({ message: "Please sign in." }, 401);
  }
  try {
    const head = (await sql<Record<string, number>>`
      select count(*)::int as total,
        count(*) filter (where created_at > now() - interval '7 days')::int as new_week,
        count(*) filter (where created_at <= now() - interval '7 days' and created_at > now() - interval '14 days')::int as new_prev,
        count(*) filter (where last_seen_at >= ${LAGOS_DAY})::int as dau,
        count(*) filter (where last_seen_at > now() - interval '7 days')::int as wau,
        count(*) filter (where last_seen_at > now() - interval '30 days')::int as mau,
        count(*) filter (where created_at < now() - interval '2 days' and created_at > now() - interval '30 days')::int as d1_of,
        count(*) filter (where created_at < now() - interval '2 days' and created_at > now() - interval '30 days' and last_seen_at >= created_at + interval '1 day')::int as d1_ok,
        count(*) filter (where created_at < now() - interval '8 days' and created_at > now() - interval '45 days')::int as d7_of,
        count(*) filter (where created_at < now() - interval '8 days' and created_at > now() - interval '45 days' and last_seen_at >= created_at + interval '7 days')::int as d7_ok,
        count(*) filter (where message_count = 0 and created_at < now() - interval '3 days')::int as never_chat,
        count(*) filter (where message_count > 0 and last_seen_at < now() - interval '14 days')::int as dormant,
        count(*) filter (where message_count > 0)::int as chatted,
        count(*) filter (where message_count >= 5)::int as used5
      from users where role = 'user'`.execute(db)).rows[0];
    const signups = (await sql<{ day: string; n: number }>`
      select to_char(d.day, 'YYYY-MM-DD') as day, count(u.id)::int as n
      from generate_series((now() at time zone 'Africa/Lagos')::date - 29, (now() at time zone 'Africa/Lagos')::date, interval '1 day') as d(day)
      left join users u on (u.created_at at time zone 'Africa/Lagos')::date = d.day::date and u.role = 'user'
      group by d.day order by d.day`.execute(db)).rows;
    let usedTool = 0;
    try {
      usedTool = (await sql<{ n: number }>`select count(distinct user_id)::int as n from app_events where action is not null and created_at > now() - interval '30 days'`.execute(db)).rows[0]?.n ?? 0;
    } catch { /* column or table missing */ }
    const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);
    const out: GrowthInfo = {
      total: head.total, newWeek: head.new_week, newPrevWeek: head.new_prev, signups,
      active: { today: head.dau, week: head.wau, month: head.mau },
      retention: { d1: pct(head.d1_ok, head.d1_of), d7: pct(head.d7_ok, head.d7_of), d1Of: head.d1_of, d7Of: head.d7_of },
      neverChatted: head.never_chat, dormant: head.dormant,
      funnel: { signedUp: head.total, sentMessage: head.chatted, used5: head.used5, usedTool },
    };
    return json(out);
  } catch (err) {
    console.error("admin growth failed", err);
    return json({ message: "Couldn't load growth numbers." }, 500);
  }
}
