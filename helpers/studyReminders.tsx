// Study notifications: a nudge to keep the study streak going. These are separate from Smith's daily
// notifications and reminders: nothing here replaces or delays them. Only people who have played at least one
// game (so a row exists) and have not switched study reminders off are ever contacted, at most twice a day.
import { sql } from "kysely";
import { db } from "./db";
import { getAppSettings } from "./appSettings";
import { sendPushNotifications } from "./webPush";

let ready = false;
export async function ensureStudyTables() {
  if (ready) return;
  await sql`create table if not exists study_progress (
    user_id integer primary key references users(id) on delete cascade,
    streak integer not null default 0, last_day date, remind boolean not null default true, updated_at timestamptz not null default now()
  )`.execute(db);
  await sql`create table if not exists study_nudges (
    user_id integer not null references users(id) on delete cascade, day date not null, slot integer not null,
    primary key (user_id, day, slot)
  )`.execute(db);
  ready = true;
}

export async function syncProgress(userId: number, streak: number, lastDay: string): Promise<void> {
  await ensureStudyTables();
  await sql`insert into study_progress (user_id, streak, last_day) values (${userId}, ${streak}, ${lastDay || null})
    on conflict (user_id) do update set streak = excluded.streak, last_day = excluded.last_day, updated_at = now()`.execute(db);
}

export async function setRemind(userId: number, on: boolean): Promise<void> {
  await ensureStudyTables();
  await sql`insert into study_progress (user_id, remind) values (${userId}, ${on})
    on conflict (user_id) do update set remind = excluded.remind, updated_at = now()`.execute(db);
}

export async function getProgress(userId: number): Promise<{ remind: boolean; known: boolean }> {
  await ensureStudyTables();
  const r = await sql<{ remind: boolean }>`select remind from study_progress where user_id = ${userId}`.execute(db);
  return { remind: r.rows[0]?.remind ?? true, known: r.rows.length > 0 };
}

type Row = { userid: number; streak: number; today: boolean; yesterday: boolean; recent: boolean };

/**
 * Called by the cron at the Lagos 17:30 slot (slot 1) and 20:30 slot (slot 2).
 * Slot 1: anyone who has not studied today and studied in the last two weeks gets one nudge.
 * Slot 2: only people whose streak of 3 or more days is still alive get a last-chance message.
 */
export async function sendStudyReminders(slot: 1 | 2): Promise<number> {
  const settings = await getAppSettings();
  if (!settings.studyModeEnabled) return 0;
  await ensureStudyTables();
  const rows = await sql<Row>`
    select p.user_id as userid, p.streak,
      (p.last_day = (now() at time zone 'Africa/Lagos')::date) as today,
      (p.last_day = (now() at time zone 'Africa/Lagos')::date - 1) as yesterday,
      (p.last_day >= (now() at time zone 'Africa/Lagos')::date - 14) as recent
    from study_progress p join users u on u.id = p.user_id
    where p.remind and u.suspended_at is null and p.last_day is not null
      and p.last_day >= (now() at time zone 'Africa/Lagos')::date - 14
      and p.last_day < (now() at time zone 'Africa/Lagos')::date
    order by p.user_id limit 400`.execute(db);

  let sent = 0;
  for (const r of rows.rows) {
    const aliveStreak = r.yesterday && r.streak >= 1;
    if (slot === 2 && !(aliveStreak && r.streak >= 3)) continue;
    const title = slot === 2 ? "Last chance tonight" : aliveStreak ? `Keep your ${r.streak}-day streak` : "Time to study";
    const body =
      slot === 2
        ? `Your ${r.streak}-day study streak ends at midnight. One quick game keeps it alive.`
        : aliveStreak
          ? `You have studied ${r.streak} day${r.streak === 1 ? "" : "s"} in a row. Play today's challenge to keep it going.`
          : "Your daily challenge is ready. Ten questions from your saved sets, ten minutes.";
    try {
      const claim = await sql<{ n: number }>`
        insert into study_nudges (user_id, day, slot) values (${r.userid}, (now() at time zone 'Africa/Lagos')::date, ${slot})
        on conflict do nothing returning 1 as n`.execute(db);
      if (claim.rows.length === 0) continue;
      const subs = await db.selectFrom("pushSubscriptions").select(["id", "subscription"]).where("userId", "=", r.userid).limit(5).execute();
      if (!subs.length) continue;
      const results = await sendPushNotifications(subs.map((x) => x.subscription), {
        title,
        body,
        url: "/study",
        icon: "/icons/smith-icon-512.png",
        tag: "study-reminder",
        ttl: 4 * 3600,
      });
      const gone = subs.filter((_, i) => results[i]?.gone).map((x) => x.id);
      if (gone.length) await db.deleteFrom("pushSubscriptions").where("id", "in", gone).execute();
      sent++;
    } catch (err) {
      console.error("study reminder failed", r.userid, err);
    }
  }
  await sql`delete from study_nudges where day < (now() at time zone 'Africa/Lagos')::date - 7`.execute(db).catch(() => undefined);
  return sent;
}
