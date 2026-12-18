import superjson from "superjson";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { findImage } from "../helpers/lessonImages";
import { schema } from "./figure_POST.schema";

const json = (body: unknown, status = 200) => new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// 60 picture lookups a minute per person keeps the free outside-request budget safe.
const hits = new Map<number, number[]>();
function limited(id: number) {
  const now = Date.now();
  if (hits.size > 500) hits.clear();
  const a = (hits.get(id) ?? []).filter((t) => now - t < 60_000);
  a.push(now);
  hits.set(id, a);
  return a.length > 60;
}

export async function handle(request: Request) {
  let uid = 0;
  try {
    uid = (await getServerUserSession(request)).user.id;
  } catch {
    return json({ figure: null }, 401);
  }
  const parsed = schema.safeParse(superjson.parse(await request.text()));
  if (!parsed.success || limited(uid)) return json({ figure: null });
  try {
    const state: { retry?: boolean } = {};
    const figure = await findImage(parsed.data.term, parsed.data.caption, { verify: true, candidates: 4, state });
    return json({ figure, retry: !figure && !!state.retry });
  } catch {
    return json({ figure: null });
  }
}
