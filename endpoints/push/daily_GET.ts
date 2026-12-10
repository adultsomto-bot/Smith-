import { sql } from "kysely";
import { db } from "../../helpers/db";
import { DAILY_SLOTS, dailyMessageFor, slotForMinutes } from "../../helpers/dailyMessages";
import type { OutputType } from "./daily_GET.schema";
import { enqueuePushJob } from "../../helpers/pushQueue";


function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Called five times a day by the Worker's cron trigger (worker/index.ts), or by hand with the secret key.
/**
 * Sends one of the five daily notifications (5:30 AM, 10:30 AM, 1:30 PM, 5:30 PM, 8:30 PM, Lagos time).
 * A free cron service calls this with the secret key at those times. The slot is picked from the time of
 * day, each slot sends at most once per day, and each slot rotates through its own messages so the text
 * changes every day. Only the key holder can trigger it.
 *
 * Optional query parameters: dry=1 (count devices, send nothing), force=1 (send again, for testing) and
 * slot=0..4 (choose a slot instead of using the time of day).
 */
export async function handle(request: Request) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key") ?? "";
  const stored = await db.selectFrom("appSettings").select("value").where("key", "=", "pushCronKey").executeTakeFirst();
  if (!stored || key.length < 16 || !safeEqual(key, stored.value)) {
    return json({ message: "Not allowed." }, 401);
  }

  const dry = url.searchParams.get("dry") === "1";
  const force = url.searchParams.get("force") === "1";
  // Times are counted in Lagos time (UTC+1).
  const lagos = new Date(Date.now() + 3_600_000);
  const day = lagos.toISOString().slice(0, 10);
  const asked = Number(url.searchParams.get("slot"));
  const slot =
    url.searchParams.has("slot") && Number.isInteger(asked) && asked >= 0 && asked < DAILY_SLOTS.length
      ? asked
      : slotForMinutes(lagos.getUTCHours() * 60 + lagos.getUTCMinutes());

  try {
    const subs = await db
      .selectFrom("pushSubscriptions as p")
      .leftJoin("users as u", "u.id", "p.userId")
      .select(["p.id", "p.subscription", "p.displayMode", "u.suspendedAt"])
      .execute();
    const active = subs.filter((s) => !s.suspendedAt);

    if (dry) {
      const out: OutputType = { status: "dry_run", day, slot, slotLabel: DAILY_SLOTS[slot].label, devices: active.length };
      return json(out);
    }

    const claimed = await db
      .insertInto("pushRuns")
      .values({ day, slot })
      .onConflict((oc) => oc.columns(["day", "slot"]).doNothing())
      .returning("day")
      .executeTakeFirst();
    if (!claimed && !force) {
      const out: OutputType = {
        status: "already_sent",
        day,
        slot,
        slotLabel: DAILY_SLOTS[slot].label,
        devices: active.length,
      };
      return json(out);
    }

    const before = await db
      .selectFrom("pushRuns")
      .select(db.fn.countAll<number>().as("n"))
      .where("slot", "=", slot)
      .where("day", "<", sql<Date>`${day}::date`)
      .executeTakeFirst();
    const { index, message } = dailyMessageFor(slot, Number(before?.n ?? 0));

    // Twice a day, phones that still use Smith in the browser get an "Install Smith" notification instead.
    // Tapping it opens Smith on its install screen. Installed phones keep getting the normal message.
    // The notifications go out in small batches (see helpers/pushQueue), so this only queues them.
    const nudgeSlot = slot === 1 || slot === 3;
    const run = { day, slot, index };
    await enqueuePushJob({
      id: `${day}-${slot}-normal`,
      devices: nudgeSlot ? "standalone" : "all",
      run,
      payload: {
        title: message.title,
        body: message.body,
        url: "/",
        icon: "/icons/smith-icon-512.png",
        tag: `daily-${day}-${slot}`,
        ttl: 3 * 3600,
        urgency: "normal",
      },
    });
    if (nudgeSlot) {
      await enqueuePushJob({
        id: `${day}-${slot}-install`,
        devices: "browser",
        run: { day, slot, index: null },
        payload: {
          title: "Install Smith on your phone",
          body: "Tap to install Smith. It opens faster, works like a real app and keeps your daily nudges coming.",
          url: "/?install=1",
          icon: "/icons/smith-icon-512.png",
          tag: `install-${day}-${slot}`,
          ttl: 3 * 3600,
          urgency: "normal",
          actions: [{ action: "install", title: "Install Smith", url: "/?install=1" }],
        },
      });
    }

    const out: OutputType = {
      status: "sent",
      day,
      slot,
      slotLabel: DAILY_SLOTS[slot].label,
      devices: active.length,
      sent: 0,
      failed: 0,
      removed: 0,
      title: message.title,
      body: message.body,
    };
    return json(out);
  } catch (err) {
    console.error("daily push failed", err);
    return json({ message: "Couldn't send the notifications." }, 500);
  }
}

