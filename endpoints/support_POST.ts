import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { schema, SUPPORT_CATEGORIES, type SupportCategory, type SupportThreadItem } from "./support_POST.schema";

const MAX_PER_DAY = 5;

function json(body: unknown, status = 200) {
  return new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export async function handle(request: Request) {
  let userId: number;
  try {
    const { user } = await getServerUserSession(request);
    userId = user.id;
  } catch {
    return json({ message: "Please sign in." }, 401);
  }

  try {
    const parsed = schema.safeParse(superjson.parse(await request.text()));
    if (!parsed.success) return json({ message: parsed.error.issues[0]?.message ?? "Invalid request" }, 400);
    const input = parsed.data;

    if (input.op === "send") {
      const since = new Date(Date.now() - 86_400_000);
      const recent = await db
        .selectFrom("supportMessages")
        .select(db.fn.countAll<number>().as("n"))
        .where("userId", "=", userId)
        .where("createdAt", ">=", since)
        .executeTakeFirst();
      if (Number(recent?.n ?? 0) >= MAX_PER_DAY) {
        return json({ message: "You've sent a few messages today already. Please try again tomorrow." }, 429);
      }
      await db.insertInto("supportMessages").values({ userId, category: input.category, body: input.body }).execute();
      return json({ ok: true });
    }

    // op === "mine"
    const rows = await db
      .selectFrom("supportMessages")
      .select(["id", "category", "body", "createdAt", "adminReply", "repliedAt"])
      .where("userId", "=", userId)
      .orderBy("createdAt", "desc")
      .orderBy("id", "desc")
      .limit(20)
      .execute();

    // Opening the list counts as reading the developer's replies.
    await db
      .updateTable("supportMessages")
      .set({ replySeenAt: sql`now()` })
      .where("userId", "=", userId)
      .where("adminReply", "is not", null)
      .where((eb) => eb.or([eb("replySeenAt", "is", null), eb("replySeenAt", "<", eb.ref("repliedAt"))]))
      .execute();

    const items: SupportThreadItem[] = rows.map((r) => ({
      id: r.id,
      category: (SUPPORT_CATEGORIES as readonly string[]).includes(r.category) ? (r.category as SupportCategory) : "idea",
      body: r.body,
      createdAt: r.createdAt,
      adminReply: r.adminReply,
      repliedAt: r.repliedAt,
    }));
    return json({ items });
  } catch (err) {
    console.error("support endpoint error", err);
    return json({ message: "Something went wrong. Please try again." }, 500);
  }
}
