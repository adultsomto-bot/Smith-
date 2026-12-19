// Tells the owner's phone when something is wrong. Runs from the cron every few hours; never sends the same alert twice in 6 hours.
import { sql } from "kysely";
import { db } from "./db";
import { sendPushNotifications } from "./webPush";

async function recently(key: string, hours: number): Promise<boolean> {
  const r = await db.selectFrom("appSettings").select("value").where("key", "=", key).executeTakeFirst();
  return !!r && Date.now() - Number(r.value) < hours * 3_600_000;
}
async function mark(key: string) {
  const value = String(Date.now());
  await db.insertInto("appSettings").values({ key, value }).onConflict((oc) => oc.column("key").doUpdateSet({ value })).execute();
}

export async function checkAdminAlerts(): Promise<string[]> {
  const problems: string[] = [];
  const r = await sql<{ calls: number; failed: number }>`
    select count(*)::int as calls, count(*) filter (where not ok)::int as failed
    from ai_events where created_at > now() - interval '3 hours' and routing <> 'test'`.execute(db);
  const { calls, failed } = r.rows[0] ?? { calls: 0, failed: 0 };
  if (calls >= 8 && failed / calls >= 0.4) problems.push(`${failed} of ${calls} AI answers failed in the last 3 hours. Check the AI tab.`);
  const rl = await sql<{ n: number }>`select count(*)::int as n from ai_events where created_at > now() - interval '3 hours' and error_kind = 'rate_limit'`.execute(db);
  if ((rl.rows[0]?.n ?? 0) >= 15) problems.push(`The free AI limits were hit ${rl.rows[0].n} times today. Add another free key.`);
  const size = await sql<{ mb: number }>`select (pg_database_size(current_database()) / 1048576)::int as mb`.execute(db);
  if ((size.rows[0]?.mb ?? 0) >= 400) problems.push(`The database is ${size.rows[0].mb} MB of the 512 MB free limit.`);
  if (problems.length === 0) return [];
  if (await recently("alert.last", 6)) return problems;
  const subs = await sql<{ subscription: unknown }>`
    select s.subscription from push_subscriptions s join users u on u.id = s.user_id where u.role = 'admin' limit 5`.execute(db);
  if (subs.rows.length === 0) return problems;
  await sendPushNotifications(subs.rows.map((x) => x.subscription), {
    title: "Smith needs attention",
    body: problems[0],
    tag: "smith-admin-alert",
    url: "/admin",
    ttl: 6 * 3600,
  });
  await mark("alert.last");
  return problems;
}

/** One short morning summary on the owner's phone: new people, messages, problems. Sent once a day by the cron. */
export async function sendDailyReport(): Promise<boolean> {
  const today = new Date().toISOString().slice(0, 10);
  const last = await db.selectFrom("appSettings").select("value").where("key", "=", "report.last").executeTakeFirst();
  if (last?.value === today) return false;
  const r = await sql<{ users: number; newusers: number; messages: number; active: number; failed: number; rate: number; mb: number; wk: number }>`
    select (select count(*)::int from users) as users,
      (select count(*)::int from ai_events where error_kind = 'rate_limit' and created_at > now() - interval '24 hours') as rate,
      (select (pg_database_size(current_database()) / 1048576)::int) as mb,
      (select count(distinct user_id)::int from app_events where created_at > now() - interval '7 days') as wk,
      (select count(*)::int from users where created_at > now() - interval '24 hours') as newusers,
      (select count(*)::int from app_events where kind = 'message' and created_at > now() - interval '24 hours') as messages,
      (select count(distinct user_id)::int from app_events where created_at > now() - interval '24 hours') as active,
      (select count(*)::int from ai_events where not ok and routing <> 'test' and created_at > now() - interval '24 hours') as failed`.execute(db);
  const x = r.rows[0];
  const subs = await sql<{ subscription: unknown }>`
    select s.subscription from push_subscriptions s join users u on u.id = s.user_id where u.role = 'admin' limit 5`.execute(db);
  const value = today;
  await db.insertInto("appSettings").values({ key: "report.last", value }).onConflict((oc) => oc.column("key").doUpdateSet({ value })).execute();
  if (!x || subs.rows.length === 0) return false;
  await sendPushNotifications(subs.rows.map((s) => s.subscription), {
    title: "Smith daily report",
    body: `${x.messages} messages from ${x.active} people yesterday · ${x.newusers} new (${x.users} total) · ${x.failed} AI failures · ${x.rate} limit hits · ${x.wk} active this week · database ${x.mb} of 512 MB`,
    tag: "smith-daily-report",
    url: "/admin",
    ttl: 12 * 3600,
  });
  return true;
}
