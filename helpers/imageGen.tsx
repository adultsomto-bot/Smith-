// Free image generation for Smith, using Cloudflare Workers AI (FLUX.1 schnell).
// Limits: 3 images per person per day (Nigeria time), plus an owner-set daily cap for everyone together.
// The owner can switch it off from Admin. Failed attempts never count against anyone.
import { sql } from "kysely";
import { db } from "./db";
import { getEnv } from "./env";

export const PER_USER_DAILY = 3;
const DEFAULT_GLOBAL_CAP = 30;
const MODEL = "@cf/black-forest-labs/flux-1-schnell";

export class ImageError extends Error {}

const BLOCKED =
  /\b(nude|nudes|naked|nsfw|porn\w*|sex|sexual\w*|sexy|erotic\w*|explicit|topless|lingerie|fetish|genital\w*|nipples?|breasts?|boobs?|gore|gory|beheading|mutilat\w*|dismember\w*|rape|child\s*abuse|molest\w*|suicide)\b/i;

async function ensure() {
  await sql`create table if not exists image_gen (
    id serial primary key, user_id integer not null, prompt text not null, created_at timestamptz not null default now()
  )`.execute(db);
  await sql`create index if not exists image_gen_day on image_gen (created_at)`.execute(db);
}

async function setting(key: string): Promise<string | null> {
  try {
    const r = await sql<{ value: string }>`select value from app_settings where key = ${key}`.execute(db);
    return r.rows[0]?.value ?? null;
  } catch {
    return null;
  }
}

async function saveSetting(key: string, value: string) {
  await sql`insert into app_settings (key, value) values (${key}, ${value})
    on conflict (key) do update set value = excluded.value`.execute(db);
}

const today = sql`((created_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date)`;

export async function imageStats() {
  const enabled = (await setting("image.enabled")) !== "0";
  const cap = Math.max(0, Math.min(500, Number(await setting("image.cap")) || DEFAULT_GLOBAL_CAP));
  let used = 0;
  let people = 0;
  let week = 0;
  try {
    await ensure();
    const r = await sql<{ n: number; p: number; w: number }>`
      select count(*) filter (where ${today})::int as n,
             count(distinct user_id) filter (where ${today})::int as p,
             count(*) filter (where created_at > now() - interval '7 days')::int as w
      from image_gen`.execute(db);
    used = r.rows[0]?.n ?? 0;
    people = r.rows[0]?.p ?? 0;
    week = r.rows[0]?.w ?? 0;
    await sql`delete from image_gen where created_at < now() - interval '30 days'`.execute(db);
  } catch {
    // table not ready: report zeros
  }
  return { enabled, cap, usedToday: used, peopleToday: people, week, perUser: PER_USER_DAILY, configured: imageConfigured() };
}

export async function setImageConfig(patch: { enabled?: boolean; cap?: number }) {
  if (typeof patch.enabled === "boolean") await saveSetting("image.enabled", patch.enabled ? "1" : "0");
  if (typeof patch.cap === "number") await saveSetting("image.cap", String(Math.max(0, Math.min(500, Math.round(patch.cap)))));
  return imageStats();
}

export const imageConfigured = () => !!(getEnv("CLOUDFLARE_API_TOKEN") ?? "").trim() && /^[a-f0-9]{16,64}$/i.test((getEnv("CLOUDFLARE_ACCOUNT_ID") ?? "").trim());

export async function generateImage(rawPrompt: string, userId?: number): Promise<{ dataUrl: string; remaining: number }> {
  if (!userId) throw new ImageError("Drawing pictures needs the person to be signed in.");
  const prompt = rawPrompt.replace(/\s+/g, " ").trim().slice(0, 700);
  if (prompt.length < 3) throw new ImageError("The picture description was empty.");
  if (BLOCKED.test(prompt)) throw new ImageError("Smith does not make that kind of picture (explicit, violent or harmful content). Offer to draw something else.");
  if (!imageConfigured()) throw new ImageError("Image generation is not connected yet. The owner must have CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID set.");

  const stats = await imageStats();
  if (!stats.enabled) throw new ImageError("Image generation is switched off right now.");
  if (stats.usedToday >= stats.cap) throw new ImageError("Smith's free image allowance for everyone is used up for today. It resets at midnight Nigeria time. Offer a written description meanwhile.");
  const mine = await sql<{ n: number }>`select count(*)::int as n from image_gen where user_id = ${userId} and ${today}`.execute(db);
  const used = mine.rows[0]?.n ?? 0;
  if (used >= PER_USER_DAILY) throw new ImageError(`This person has used all ${PER_USER_DAILY} of their free pictures for today. It resets at midnight Nigeria time.`);

  const id = (getEnv("CLOUDFLARE_ACCOUNT_ID") ?? "").trim();
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${id}/ai/run/${MODEL}`, {
    method: "POST",
    signal: AbortSignal.timeout(45_000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${(getEnv("CLOUDFLARE_API_TOKEN") ?? "").trim()}` },
    body: JSON.stringify({ prompt, steps: 6 }),
  });
  const data: any = await res.json().catch(() => null);
  const b64 = data?.result?.image;
  if (!res.ok || typeof b64 !== "string" || b64.length < 100) {
    const why = String(data?.errors?.[0]?.message ?? "").slice(0, 160);
    console.error("image generation failed", res.status, why);
    if (res.status === 429 || /limit|quota|neuron/i.test(why)) throw new ImageError("The free image allowance for today has run out. Try again tomorrow.");
    if (/nsfw|safety|flagged|inappropriate/i.test(why)) throw new ImageError("The image model refused that description. Offer to draw something different.");
    throw new ImageError("The image service did not answer. Ask the person to try again in a moment.");
  }
  await sql`insert into image_gen (user_id, prompt) values (${userId}, ${prompt.slice(0, 300)})`.execute(db).catch(() => undefined);
  return { dataUrl: `data:image/jpeg;base64,${b64}`, remaining: Math.max(0, PER_USER_DAILY - used - 1) };
}
