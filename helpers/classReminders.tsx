// Class reminders: one morning notification (Lagos 05:30) listing today's classes, only for people who turned it on.
import { sql } from "kysely";
import { db } from "./db";
import { sendPushNotifications } from "./webPush";
import { cleanEntries, byTime, DAYS, type ClassEntry } from "./timetable";

let ready = false;
export async function ensureTimetables() {
  if (ready) return;
  await sql`create table if not exists timetables (
    user_id integer primary key references users(id) on delete cascade,
    entries jsonb not null default '[]', remind boolean not null default false,
    last_sent date, updated_at timestamptz not null default now()
  )`.execute(db);
  ready = true;
}

export async function getTimetable(userId: number): Promise<{ entries: ClassEntry[]; remind: boolean } | null> {
  await ensureTimetables();
  const r = await sql<{ entries: unknown; remind: boolean }>`select entries, remind from timetables where user_id = ${userId}`.execute(db);
  const row = r.rows[0];
  return row ? { entries: cleanEntries(row.entries), remind: row.remind } : null;
}

export async function saveTimetable(userId: number, entries: ClassEntry[], remind: boolean) {
  await ensureTimetables();
  const json = JSON.stringify(entries);
  await sql`insert into timetables (user_id, entries, remind) values (${userId}, ${json}::jsonb, ${remind})
    on conflict (user_id) do update set entries = excluded.entries, remind = excluded.remind, updated_at = now()`.execute(db);
}

export async function sendClassReminders(): Promise<number> {
  await ensureTimetables();
  const today = new Date(Date.now() + 3600_000).getUTCDay(); // Lagos is UTC+1, no daylight saving
  const rows = await sql<{ user_id: number; entries: unknown }>`
    select t.user_id, t.entries from timetables t join users u on u.id = t.user_id
    where t.remind and u.suspended_at is null
      and (t.last_sent is null or t.last_sent < (now() at time zone 'Africa/Lagos')::date)
    order by t.user_id limit 400`.execute(db);
  let sent = 0;
  for (const r of rows.rows) {
    const list = cleanEntries(r.entries).filter((e) => e.day === today).sort(byTime);
    if (!list.length) continue;
    try {
      const claim = await sql`update timetables set last_sent = (now() at time zone 'Africa/Lagos')::date
        where user_id = ${r.user_id} and (last_sent is null or last_sent < (now() at time zone 'Africa/Lagos')::date) returning 1`.execute(db);
      if (claim.rows.length === 0) continue;
      const subs = await db.selectFrom("pushSubscriptions").select(["id", "subscription"]).where("userId", "=", r.user_id).limit(5).execute();
      if (!subs.length) continue;
      const body = list.slice(0, 4).map((e) => `${e.start} ${e.course || "Class"}${e.venue ? ` (${e.venue})` : ""}`).join(" · ") + (list.length > 4 ? ` +${list.length - 4} more` : "");
      const results = await sendPushNotifications(subs.map((s) => s.subscription), {
        title: `${list.length} class${list.length === 1 ? "" : "es"} today, ${DAYS[today]}`,
        body,
        url: "/timetable",
        icon: "/icons/smith-icon-512.png",
        tag: "class-reminder",
        ttl: 6 * 3600,
      });
      const gone = subs.filter((_, i) => results[i]?.gone).map((s) => s.id);
      if (gone.length) await db.deleteFrom("pushSubscriptions").where("id", "in", gone).execute();
      sent++;
    } catch (err) {
      console.error("class reminder failed", r.user_id, err);
    }
  }
  return sent;
}
