import { logAudit } from "../../helpers/adminAudit";
import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { enqueuePushJob, countDevices, processPushQueue } from "../../helpers/pushQueue";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { sendPushNotifications } from "../../helpers/webPush";
import { schema, type BroadcastResult, type PushStats, type TestResult } from "./push_POST.schema";

/** Cloudflare's free plan allows about 50 outgoing calls per request, but encrypting for each phone uses processing time, so one small batch is sent per call and the dashboard asks again until everyone has it. */
const BATCHES_PER_CALL = 1;

async function drain() {
  let sent = 0;
  let failed = 0;
  let removed = 0;
  let pending = false;
  for (let i = 0; i < BATCHES_PER_CALL; i++) {
    const step = await processPushQueue();
    sent += step.sent;
    failed += step.failed;
    removed += step.removed;
    pending = step.pending;
    if (!step.processed || !step.pending) break;
  }
  return { sent, failed, removed, pending };
}

const MIN_GAP_MS = 20_000;

function json(body: unknown, status = 200) {
  return new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// Owner-only: notification numbers and a one-off message to every phone that turned notifications on.
export async function handle(request: Request) {
  let adminId = 0;
  let adminEmail = "";
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin") return json({ message: "Admins only." }, 403);
    adminId = user.id;
    adminEmail = user.email;
  } catch {
    return json({ message: "Please sign in." }, 401);
  }

  try {
    const parsed = schema.safeParse(superjson.parse(await request.text()));
    if (!parsed.success) return json({ message: parsed.error.issues[0]?.message ?? "That request wasn't valid." }, 400);
    const input = parsed.data;

    if (input.op === "stats") {
      const [modes, runs] = await Promise.all([
        db
          .selectFrom("pushSubscriptions")
          .select(["displayMode"])
          .select(db.fn.countAll<number>().as("n"))
          .groupBy("displayMode")
          .execute(),
        db
          .selectFrom("pushRuns")
          .select(["day", "slot", "sent", "failed", "removed"])
          .orderBy("day", "desc")
          .orderBy("slot", "desc")
          .limit(10)
          .execute(),
      ]);
      const installed = Number(modes.find((m) => m.displayMode === "standalone")?.n ?? 0);
      const browser = modes.filter((m) => m.displayMode !== "standalone").reduce((s, m) => s + Number(m.n), 0);
      const out: PushStats = {
        phones: installed + browser,
        installed,
        browser,
        recent: runs.map((r) => ({
          day: new Date(r.day).toISOString().slice(0, 10),
          slot: r.slot,
          sent: r.sent,
          failed: r.failed,
          removed: r.removed,
        })),
      };
      return json(out);
    }

    if (input.op === "continue") {
      const step = await drain();
      const total = await countDevices("all");
      const out: BroadcastResult = { ...step, total };
      return json(out);
    }

    if (input.op === "test") {
      const subs = await db.selectFrom("pushSubscriptions").select(["id", "subscription"]).where("userId", "=", adminId).limit(10).execute();
      if (subs.length === 0) {
        const none: TestResult = { devices: 0, delivered: 0, lines: ["This account has no device with notifications turned on yet. Tap “Turn on notifications on this device” first."] };
        return json(none);
      }
      const results = await sendPushNotifications(subs.map((s) => s.subscription), {
        title: "Smith test",
        body: "If you can read this, notifications work.",
        url: "/admin",
        icon: "/icons/smith-icon-512.png",
        tag: `test-${Date.now()}`,
        ttl: 300,
        urgency: "high",
      });
      const gone = subs.filter((_, i) => results[i]?.gone).map((s) => s.id);
      if (gone.length) await db.deleteFrom("pushSubscriptions").where("id", "in", gone).execute();
      const lines = results.map((r, i) =>
        r.success
          ? `Device ${i + 1}: delivered to the push service (status ${r.status}).`
          : r.gone
            ? `Device ${i + 1}: that notification subscription has expired, so it was removed. Turn notifications on again.`
            : `Device ${i + 1}: the push service refused it (status ${r.status ?? "no answer"}). Turn notifications off and on again on that device.`,
      );
      const out: TestResult = { devices: subs.length, delivered: results.filter((r) => r.success).length, lines };
      return json(out);
    }

    // Broadcast: at most one a minute, so a double tap cannot send twice.
    const last = await db.selectFrom("appSettings").select("value").where("key", "=", "lastBroadcastAt").executeTakeFirst();
    if (last && Date.now() - Number(last.value) < MIN_GAP_MS) {
      return json({ message: "Wait a few seconds before sending another notification." }, 429);
    }
    await db
      .insertInto("appSettings")
      .values({ key: "lastBroadcastAt", value: String(Date.now()) })
      .onConflict((oc) => oc.column("key").doUpdateSet({ value: String(Date.now()), updatedAt: sql`now()` }))
      .execute();

    // Phones are reached in small batches. The first batches go out right now; the dashboard keeps asking for the
    // rest ("continue") until everyone has it. The cron trigger also finishes any job left over.
    const devices = await countDevices("all");
    await enqueuePushJob({
      id: `broadcast-${Date.now()}`,
      devices: "all",
      payload: {
        title: input.title,
        body: input.body,
        url: "/",
        icon: "/icons/smith-icon-512.png",
        tag: `broadcast-${Date.now()}`,
        ttl: 24 * 3600,
        urgency: "normal",
      },
    });
    await logAudit({ id: adminId, email: adminEmail }, "Sent notification to everyone", input.title, input.body);
    const step = await drain();
    const out: BroadcastResult = { ...step, total: devices };
    return json(out);
  } catch (err) {
    console.error("admin push failed", err);
    const why = err instanceof Error ? err.message.slice(0, 200) : "";
    return json({ message: why ? `Couldn't complete that: ${why}` : "Couldn't complete that." }, 500);
  }
}

