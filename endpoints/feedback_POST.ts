import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { ensureSchema } from "../helpers/ensureSchema";
import { schema } from "./feedback_POST.schema";

const MAX_PER_HOUR = 60;

function json(body: unknown, status = 200) {
  return new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// Saves a thumbs up or down on a reply. Only the rating and reason are stored, never the chat text.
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
    if (!parsed.success) return json({ message: "That feedback wasn't valid." }, 400);
    const { rating, reason, mode } = parsed.data;

    const since = new Date(Date.now() - 3_600_000);
    const recent = await db
      .selectFrom("replyFeedback")
      .select(db.fn.countAll<number>().as("n"))
      .where("userId", "=", userId)
      .where("createdAt", ">=", since)
      .executeTakeFirst();
    if (Number(recent?.n ?? 0) >= MAX_PER_HOUR) {
      return json({ message: "Thanks, that's plenty of feedback for now." }, 429);
    }

    await ensureSchema();
    // Which model wrote the reply being rated: this person's latest successful AI call in the last 15 minutes.
    let provider: string | null = null;
    let model: string | null = null;
    try {
      const last = await sql<{ provider: string; model: string }>`
        select provider, model from ai_events
        where user_id = ${userId} and ok and routing <> 'test' and created_at >= now() - interval '15 minutes'
        order by created_at desc limit 1`.execute(db);
      provider = last.rows[0]?.provider ?? null;
      model = last.rows[0]?.model ?? null;
    } catch {
      /* rating still saves without it */
    }
    await sql`insert into reply_feedback (user_id, rating, reason, mode, provider, model)
      values (${userId}, ${rating}, ${rating === -1 ? (reason ?? null) : null}, ${mode ?? null}, ${provider}, ${model})`.execute(db);
    await db.updateTable("users").set({ lastSeenAt: sql`now()` }).where("id", "=", userId).execute();
    return json({ ok: true });
  } catch (err) {
    console.error("feedback failed", err);
    return json({ message: "Couldn't save your feedback." }, 500);
  }
}
