// "Watch this page": Smith checks a web page a few times a day and sends a notification when it changes.
// Checks run from the Worker's cron triggers (worker/index.ts), a few pages per run so they stay inside the free plan.
import { sql } from "kysely";
import { db } from "./db";
import { ensureSchema } from "./ensureSchema";
import { sendPushNotifications } from "./webPush";
import { htmlToText, safeGet } from "./smithTools";

const MAX_WATCHES_PER_USER = 5;
const PER_RUN = 8;

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The readable text of a page, reduced to what matters so ads, timestamps and layout noise rarely count as a change. */
async function snapshot(url: string): Promise<{ title: string; text: string; hash: string }> {
  const r = await safeGet(url, 500_000);
  if (r.status >= 400) throw new Error(`The page answered with status ${r.status}.`);
  const isHtml = r.type.includes("html") || /^\s*<(!doctype|html)/i.test(r.text);
  const { title, text: raw } = isHtml ? htmlToText(r.text) : { title: "", text: r.text };
  const text = raw
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60_000);
  return { title, text, hash: await sha256(text) };
}

export type WatchAction = "add" | "list" | "remove";

export async function manageWatch(userId: number, action: WatchAction, url: string, label: string, watchFor: string): Promise<unknown> {
  await ensureSchema();
  if (action === "list") {
    const rows = await sql<{ id: number; url: string; label: string; watchfor: string; lastcheckedat: string | null; lastchangedat: string | null }>`
      select id, url, label, watch_for as watchfor, last_checked_at as lastcheckedat, last_changed_at as lastchangedat from page_watches where user_id = ${userId} order by id`.execute(db);
    return { watching: rows.rows.map((r) => ({ id: r.id, url: r.url, label: r.label, looking_for: r.watchfor, last_checked: r.lastcheckedat, last_changed: r.lastchangedat })) };
  }
  if (action === "remove") {
    const res = await sql`delete from page_watches where user_id = ${userId} and (url = ${url} or label = ${label || "\u0000"})`.execute(db);
    return { removed: Number(res.numAffectedRows ?? 0) };
  }
  // add: the first look happens now, so the page's current state is the starting point.
  if (!url) return { error: "No page address was given." };
  const count = await sql<{ n: number }>`select count(*)::int as n from page_watches where user_id = ${userId}`.execute(db);
  if ((count.rows[0]?.n ?? 0) >= MAX_WATCHES_PER_USER) return { error: `You can watch up to ${MAX_WATCHES_PER_USER} pages. Ask me to stop watching one first.` };
  const snap = await snapshot(url);
  await sql`
    insert into page_watches (user_id, url, label, watch_for, last_hash, last_summary, last_checked_at)
    values (${userId}, ${url}, ${label || snap.title.slice(0, 80)}, ${watchFor}, ${snap.hash}, ${snap.text.slice(0, 1500)}, now())`.execute(db);
  return {
    watching: url,
    title: snap.title,
    note: "Smith will check this page a few times a day and send a notification if it changes. The person must have notifications turned on in Smith's settings to get the alert.",
  };
}

/** Called by the cron trigger. Checks the watches that have waited longest. */
export async function checkWatches(): Promise<void> {
  await ensureSchema();
  const due = await sql<{ id: number; userid: number; url: string; label: string; watchfor: string; lasthash: string | null; failcount: number }>`
    select id, user_id as userid, url, label, watch_for as watchfor, last_hash as lasthash, fail_count as failcount from page_watches
    where last_checked_at is null or last_checked_at < now() - interval '2 hours'
    order by last_checked_at asc nulls first limit ${PER_RUN}`.execute(db);

  for (const w of due.rows) {
    try {
      const snap = await snapshot(w.url);
      if (w.lasthash && snap.hash !== w.lasthash) {
        const terms = w.watchfor.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
        const hit = terms.find((t) => snap.text.toLowerCase().includes(t));
        // With a keyword to look for, only tell the person when it appears; otherwise any change counts.
        if (terms.length === 0 || hit) {
          const subs = await db.selectFrom("pushSubscriptions").select(["id", "subscription"]).where("userId", "=", w.userid).limit(5).execute();
          if (subs.length) {
            const results = await sendPushNotifications(subs.map((x) => x.subscription), {
              title: "Smith spotted a change",
              body: hit ? `${w.label || w.url} now mentions “${hit}”.` : `${w.label || w.url} has changed. Tap to ask Smith what's new.`,
              url: "/",
              icon: "/icons/smith-icon-512.png",
              tag: `watch-${w.id}`,
              ttl: 24 * 3600,
            });
            const gone = subs.filter((_, i) => results[i]?.gone).map((x) => x.id);
            if (gone.length) await db.deleteFrom("pushSubscriptions").where("id", "in", gone).execute();
          }
        }
        await sql`update page_watches set last_hash = ${snap.hash}, last_summary = ${snap.text.slice(0, 1500)}, last_checked_at = now(), last_changed_at = now(), fail_count = 0 where id = ${w.id}`.execute(db);
      } else {
        await sql`update page_watches set last_hash = ${snap.hash}, last_checked_at = now(), fail_count = 0 where id = ${w.id}`.execute(db);
      }
    } catch (err) {
      console.error("watch check failed", w.url, err);
      // Give up on a page that keeps failing (removed or blocked), so it doesn't waste the free allowance.
      if (w.failcount >= 6) await sql`delete from page_watches where id = ${w.id}`.execute(db);
      else await sql`update page_watches set fail_count = fail_count + 1, last_checked_at = now() where id = ${w.id}`.execute(db);
    }
  }
}
