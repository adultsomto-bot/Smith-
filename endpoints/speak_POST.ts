import { getServerUserSession, AccountSuspendedError } from "../helpers/getServerUserSession";
import { speakNaturally } from "../helpers/naturalVoice";
import { schema } from "./speak_POST.schema";

const RATE = { max: 40, windowMs: 60_000 };
const buckets = new Map<number, { count: number; resetAt: number }>();

function limited(userId: number): boolean {
  const now = Date.now();
  if (buckets.size > 500) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  }
  const b = buckets.get(userId);
  if (!b || b.resetAt <= now) {
    buckets.set(userId, { count: 1, resetAt: now + RATE.windowMs });
    return false;
  }
  b.count += 1;
  return b.count > RATE.max;
}

const fallback = (status: number) => new Response(JSON.stringify({ code: "fallback" }), { status, headers: { "Content-Type": "application/json" } });

export async function handle(request: Request) {
  let userId: number;
  try {
    const { user } = await getServerUserSession(request);
    userId = user.id;
  } catch (err) {
    return fallback(err instanceof AccountSuspendedError ? 403 : 401);
  }
  if (limited(userId)) return fallback(429);

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fallback(400);

  try {
    const audio = await speakNaturally(userId, parsed.data.text.trim(), parsed.data.voice);
    if (!audio) return fallback(503);
    return new Response(audio.bytes, { headers: { "Content-Type": audio.mime, "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("speak failed", err);
    return fallback(503);
  }
}
