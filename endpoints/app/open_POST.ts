import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { getAppSettings, publicSettings } from "../../helpers/appSettings";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { cleanDeviceId, countMessagesToday } from "../../helpers/usageTracking";
import { schema, type OutputType } from "./open_POST.schema";

// One person reloading the page should count as one visit, not ten.
const SAME_VISIT_MS = 30 * 60 * 1000;

export async function handle(request: Request) {
  let deviceId: string | null = null;
  try {
    const parsed = schema.safeParse(superjson.parse(await request.text()));
    if (parsed.success) deviceId = cleanDeviceId(parsed.data.deviceId);
  } catch {
    // an unreadable body just means an anonymous, untracked visit
  }

  let userId: number | null = null;
  try {
    const { user } = await getServerUserSession(request);
    userId = user.id;
  } catch {
    // signed out (or suspended): recorded as a guest visit
  }

  // Counting visits must never stop Smith from opening.
  try {
    if (deviceId) {
      const since = new Date(Date.now() - SAME_VISIT_MS);
      let recent = db
        .selectFrom("appEvents")
        .select("id")
        .where("kind", "=", "open")
        .where("deviceId", "=", deviceId)
        .where("createdAt", ">=", since);
      recent = userId === null ? recent.where("userId", "is", null) : recent.where("userId", "=", userId);
      const already = await recent.limit(1).executeTakeFirst();
      if (!already) {
        const now = new Date();
        await db.insertInto("appEvents").values({ kind: "open", userId, deviceId, createdAt: now }).execute();
        if (userId !== null) {
          await db
            .updateTable("users")
            .set({ openCount: sql<number>`open_count + 1`, lastSeenAt: now })
            .where("id", "=", userId)
            .execute();
        }
      }
    }
  } catch (err) {
    console.error("open log failed", err);
  }

  const settings = await getAppSettings();

  // Two small numbers for the signed-in person: unread developer replies and today's message count.
  let unreadReplies = 0;
  let messagesToday = 0;
  if (userId !== null) {
    try {
      const [unread, used] = await Promise.all([
        db
          .selectFrom("supportMessages")
          .select(db.fn.countAll<number>().as("n"))
          .where("userId", "=", userId)
          .where("adminReply", "is not", null)
          .where((eb) => eb.or([eb("replySeenAt", "is", null), eb("replySeenAt", "<", eb.ref("repliedAt"))]))
          .executeTakeFirst(),
        settings.dailyMessageLimit > 0 ? countMessagesToday(userId) : Promise.resolve(0),
      ]);
      unreadReplies = Number(unread?.n ?? 0);
      messagesToday = used;
    } catch (err) {
      console.error("open extras failed", err);
    }
  }

  return new Response(superjson.stringify({ settings: publicSettings(settings), unreadReplies, messagesToday } satisfies OutputType), {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
