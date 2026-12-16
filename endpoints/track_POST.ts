import superjson from "superjson";
import { z } from "zod";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { recordFeature } from "../helpers/featureUse";

const schema = z.object({ feature: z.string().min(2).max(24) });
const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// "This person opened this part of Smith today." Best effort: it never blocks or breaks anything.
export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    const parsed = schema.safeParse(superjson.parse(await request.text()));
    if (!parsed.success) return json({ ok: false }, 400);
    await recordFeature(user.id, parsed.data.feature);
    return json({ ok: true });
  } catch {
    return json({ ok: false }, 401);
  }
}
