// Reminders: "remind me to call Mum at 6pm". Stored in the database and delivered two ways:
//  1. while Smith is open, the app fires them on the exact minute (helpers/useReminders.tsx);
//  2. otherwise the Worker's hourly cron sends a push notification, so a closed app is told within the hour.
import { sql } from "kysely";
import { db } from "./db";
import { ensureSchema } from "./ensureSchema";
import { sendPushNotifications } from "./webPush";

const MAX_PENDING = 20;
const MAX_AHEAD_MS = 366 * 24 * 3600 * 1000;

export type ReminderRow = { id: number; text: string; dueAt: string };

function parseDue(inMinutes: unknown, at: unknown): Date | null {
  if (typeof inMinutes === "number" && Number.isFinite(inMinutes) && inMinutes > 0) return new Date(Date.now() + Math.round(inMinutes) * 60_000);
  if (typeof at === "string" && at.trim()) {
    const d = new Date(at.trim());
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

export async function pendingReminders(userId: number, limit = 50): Promise<ReminderRow[]> {
  await ensureSchema();
  const r = await sql<{ id: number; text: string; dueat: Date }>`
    select id, text, due_at as dueat from reminders where user_id = ${userId} and sent_at is null order by due_at limit ${limit}`.execute(db);
  return r.rows.map((x) => ({ id: x.id, text: x.text, dueAt: new Date(x.dueat).toISOString() }));
}

export async function markReminderSent(userId: number, id: number): Promise<void> {
  await sql`update reminders set sent_at = now() where id = ${id} and user_id = ${userId} and sent_at is null`.execute(db);
}

export async function cancelReminder(userId: number, id: number): Promise<number> {
  const r = await sql`delete from reminders where id = ${id} and user_id = ${userId}`.execute(db);
  return Number(r.numAffectedRows ?? 0);
}

/** The tool Smith calls. */
export async function manageReminders(userId: number, action: string, text: string, inMinutes: unknown, at: unknown, id: unknown): Promise<unknown> {
  await ensureSchema();
  if (action === "list") return { reminders: await pendingReminders(userId), note: "Times are in UTC ISO format; tell the person in their own local time." };
  if (action === "cancel") {
    const n = typeof id === "number" ? id : Number(id);
    if (!Number.isInteger(n)) return { error: "Say which reminder to cancel (use list to see them)." };
    return { cancelled: await cancelReminder(userId, n) };
  }
  const body = text.replace(/\s+/g, " ").trim().slice(0, 300);
  if (!body) return { error: "What should the reminder say?" };
  const due = parseDue(inMinutes, at);
  if (!due) return { error: "No usable time was given. Use in_minutes, or at with a full ISO date and time including the time zone offset." };
  if (due.getTime() < Date.now() - 60_000) return { error: "That time has already passed. Ask the person for a future time." };
  if (due.getTime() - Date.now() > MAX_AHEAD_MS) return { error: "Reminders can be at most a year ahead." };
  const n = await sql<{ n: number }>`select count(*)::int as n from reminders where user_id = ${userId} and sent_at is null`.execute(db);
  if ((n.rows[0]?.n ?? 0) >= MAX_PENDING) return { error: `Up to ${MAX_PENDING} reminders at a time. Ask the person to cancel one first.` };
  const ins = await sql<{ id: number }>`insert into reminders (user_id, text, due_at) values (${userId}, ${body}, ${due.toISOString()}) returning id`.execute(db);
  return {
    reminder_set: true,
    id: ins.rows[0]?.id,
    text: body,
    due_at_utc: due.toISOString(),
    note: "While Smith is open the reminder appears on the exact minute. If the app is closed, a notification is sent within about an hour of the time, provided notifications are on in Smith's settings. Tell the person this once, briefly.",
  };
}

/** Called by the cron trigger: sends a push for every reminder that is due and still unsent. */
export async function deliverDueReminders(): Promise<number> {
  await ensureSchema();
  const due = await sql<{ id: number; userid: number; text: string }>`
    select id, user_id as userid, text from reminders where sent_at is null and due_at <= now() order by due_at limit 30`.execute(db);
  let sent = 0;
  for (const r of due.rows) {
    try {
      const subs = await db.selectFrom("pushSubscriptions").select(["id", "subscription"]).where("userId", "=", r.userid).limit(5).execute();
      if (subs.length) {
        const results = await sendPushNotifications(subs.map((x) => x.subscription), {
          title: "Reminder from Smith",
          body: r.text,
          url: "/",
          icon: "/icons/smith-icon-512.png",
          tag: `reminder-${r.id}`,
          ttl: 24 * 3600,
        });
        const gone = subs.filter((_, i) => results[i]?.gone).map((x) => x.id);
        if (gone.length) await db.deleteFrom("pushSubscriptions").where("id", "in", gone).execute();
        sent++;
      }
      // Marked sent even without a device, so a person with no notifications still sees it in the app next time it is opened.
      if (subs.length) await sql`update reminders set sent_at = now() where id = ${r.id}`.execute(db);
    } catch (err) {
      console.error("reminder delivery failed", r.id, err);
    }
  }
  await sql`delete from reminders where sent_at < now() - interval '14 days'`.execute(db).catch(() => undefined);
  return sent;
}
