import { isAllowedPushEndpoint } from "../helpers/security";
import superjson from "superjson";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { schema } from "./push_POST.schema";

const MAX_DEVICES_PER_USER = 10;

function json(body: unknown, status = 200) {
  return new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function identityOf(sub: Record<string, unknown>): string | null {
  for (const key of ["endpoint", "fcmToken", "apnsToken"]) {
    const value = sub[key];
    if (typeof value === "string" && value.length >= 8 && value.length <= 2000) return value;
  }
  return null;
}

// Stores or forgets the phone's morning-notification subscription. Needs a signed-in account.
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
    if (!parsed.success) return json({ message: "That request wasn't valid." }, 400);
    const input = parsed.data;

    if (input.op === "mode") {
      await db
        .updateTable("pushSubscriptions")
        .set({ displayMode: input.mode })
        .where("identity", "=", input.identity)
        .where("userId", "=", userId)
        .execute();
      return json({ ok: true });
    }

    if (input.op === "remove") {
      await db.deleteFrom("pushSubscriptions").where("identity", "=", input.identity).where("userId", "=", userId).execute();
      return json({ ok: true });
    }

    const ep = (input.subscription as Record<string, unknown>).endpoint;
    if (ep !== undefined && !isAllowedPushEndpoint(ep)) return json({ message: "That device can't receive notifications." }, 400);
    const identity = identityOf(input.subscription);
    if (!identity) return json({ message: "That device can't receive notifications." }, 400);

    // Keep a small number of devices per person; the oldest ones are dropped first.
    const mine = await db
      .selectFrom("pushSubscriptions")
      .select(["id", "identity"])
      .where("userId", "=", userId)
      .orderBy("createdAt", "desc")
      .execute();
    const stale = mine.filter((r) => r.identity !== identity).slice(MAX_DEVICES_PER_USER - 1);
    if (stale.length > 0) {
      await db
        .deleteFrom("pushSubscriptions")
        .where("id", "in", stale.map((r) => r.id))
        .execute();
    }

    await db
      .insertInto("pushSubscriptions")
      .values({ identity, subscription: input.subscription as never, userId })
      .onConflict((oc) => oc.column("identity").doUpdateSet({ subscription: input.subscription as never, userId }))
      .execute();
    return json({ ok: true });
  } catch (err) {
    console.error("push save failed", err);
    return json({ message: "Couldn't update notifications." }, 500);
  }
}
