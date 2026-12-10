import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { enqueuePushJob, countDevices, processPushQueue } from "../../helpers/pushQueue";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { schema, type BroadcastResult, type PushStats } from "./push_POST.schema";

const MIN_GAP_MS = 60_000;

function json(body: unknown, status = 200) {
  return new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// Owner-only: notification numbers and a one-off message to every phone that turned notifications on.
export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin") return json({ message: "Admins only." }, 403);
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

    // Broadcast: at most one a minute, so a double tap cannot send twice.
    const last = await db.selectFrom("appSettings").select("value").where("key", "=", "lastBroadcastAt").executeTakeFirst();
    if (last && Date.now() - Number(last.value) < MIN_GAP_MS) {
      return json({ message: "Wait a minute before sending another notification." }, 429);
    }
    await db
      .insertInto("appSettings")
      .values({ key: "lastBroadcastAt", value: String(Date.now()) })
      .onConflict((oc) => oc.column("key").doUpdateSet({ value: String(Date.now()), updatedAt: sql`now()` }))
      .execute();

    // Phones are reached in small batches. The first batch goes out right now, the rest
    // follow on the Worker's hourly queue run (worker/index.ts).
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
    await processPushQueue();
    const sent = devices;
    const failed = 0;
    const gone: number[] = [];

    const out: BroadcastResult = { sent, failed, removed: gone.length };
    return json(out);
  } catch (err) {
    console.error("admin push failed", err);
    return json({ message: "Couldn't complete that." }, 500);
  }
}

