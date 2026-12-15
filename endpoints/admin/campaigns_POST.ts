import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { logAudit } from "../../helpers/adminAudit";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import { AUDIENCES } from "../../helpers/audiences";
import { audienceCounts, cancelCampaign, createCampaign, listCampaigns, upcomingSlots } from "../../helpers/campaigns";
import { schema, type CampaignOverview, type SendResult } from "./campaigns_POST.schema";

const MIN_GAP_MS = 20_000;
const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Owner-only: notifications aimed at one group of people, sent now or at a later daily time.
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

    if (input.op === "overview") {
      const out: CampaignOverview = { audiences: await audienceCounts(), slots: upcomingSlots(), campaigns: await listCampaigns() };
      return json(out);
    }
    if (input.op === "cancel") {
      const ok = await cancelCampaign(input.id);
      if (!ok) return json({ message: "That one already started or was cancelled." }, 409);
      await logAudit({ id: adminId, email: adminEmail }, "Cancelled a scheduled notification", `#${input.id}`, "");
      return json({ ok: true });
    }

    let at: string | null = null;
    if (input.at) {
      if (!upcomingSlots().some((s) => s.at === input.at)) return json({ message: "Pick one of the offered send times." }, 400);
      at = input.at;
    } else {
      const last = await db.selectFrom("appSettings").select("value").where("key", "=", "lastBroadcastAt").executeTakeFirst();
      if (last && Date.now() - Number(last.value) < MIN_GAP_MS) return json({ message: "Wait a few seconds before sending another notification." }, 429);
      await db
        .insertInto("appSettings")
        .values({ key: "lastBroadcastAt", value: String(Date.now()) })
        .onConflict((oc) => oc.column("key").doUpdateSet({ value: String(Date.now()), updatedAt: sql`now()` as never }))
        .execute();
    }
    const id = await createCampaign({ title: input.title, body: input.body, url: input.url, audience: input.audience, at }, adminEmail);
    const label = AUDIENCES.find((a) => a.id === input.audience)?.label ?? input.audience;
    await logAudit({ id: adminId, email: adminEmail }, at ? "Scheduled a notification" : "Sent a notification", `${label}: ${input.title}`, input.body);
    const out: SendResult = { id, pending: !at };
    return json(out);
  } catch (err) {
    console.error("admin campaigns failed", err);
    const why = err instanceof Error ? err.message.slice(0, 200) : "";
    return json({ message: why ? `Couldn't complete that: ${why}` : "Couldn't complete that." }, 500);
  }
}
