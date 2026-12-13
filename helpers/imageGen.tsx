// Free image generation for Smith, using Cloudflare Workers AI (FLUX.2 klein, with FLUX.1 schnell as a fallback). It draws new pictures and edits the person's own photos.
// Limits: 3 images per person per day (Nigeria time), plus an owner-set daily cap for everyone together.
// The owner can switch it off from Admin. Failed attempts never count against anyone.
import { sql } from "kysely";
import { db } from "./db";
import { getEnv } from "./env";

export const PER_USER_DAILY = 3;
// Cloudflare's price list: about 105 neurons for a 1024x1024 FLUX.2 picture against a free 10,000 a day, so 60 a day leaves room for chat and voice.
const DEFAULT_GLOBAL_CAP = 60;
const MODEL_MAIN = "@cf/black-forest-labs/flux-2-klein-4b";
const MODEL_FALLBACK = "@cf/black-forest-labs/flux-1-schnell";
export const ASPECTS = { square: [1024, 1024], portrait: [768, 1024], landscape: [1024, 768], wide: [1280, 720], tall: [720, 1280] } as const;
export type Aspect = keyof typeof ASPECTS;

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

function pickImage(data: any): string | null {
  const b64 = data?.result?.image ?? data?.image;
  return typeof b64 === "string" && b64.length > 100 ? b64 : null;
}

async function run(model: string, init: { json?: unknown; form?: FormData }): Promise<{ b64: string | null; status: number; why: string }> {
  const id = (getEnv("CLOUDFLARE_ACCOUNT_ID") ?? "").trim();
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${id}/ai/run/${model}`, {
    method: "POST",
    signal: AbortSignal.timeout(50_000),
    headers: { Authorization: `Bearer ${(getEnv("CLOUDFLARE_API_TOKEN") ?? "").trim()}`, ...(init.json ? { "Content-Type": "application/json" } : {}) },
    body: init.form ?? JSON.stringify(init.json),
  });
  const data: any = await res.json().catch(() => null);
  return { b64: res.ok ? pickImage(data) : null, status: res.status, why: String(data?.errors?.[0]?.message ?? "").slice(0, 160) };
}

type Checked = { userId: number; prompt: string; used: number };

async function checkAllowed(rawPrompt: string, userId: number | undefined, label: string): Promise<Checked> {
  if (!userId) throw new ImageError("Pictures need the person to be signed in.");
  const prompt = rawPrompt.replace(/\s+/g, " ").trim().slice(0, 900);
  if (prompt.length < 3) throw new ImageError(`The ${label} description was empty.`);
  if (BLOCKED.test(prompt)) throw new ImageError("Smith does not make or edit that kind of picture (explicit, violent or harmful content). Offer to do something else.");
  if (!imageConfigured()) throw new ImageError("Image generation is not connected yet. The owner must have CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID set.");
  const stats = await imageStats();
  if (!stats.enabled) throw new ImageError("Pictures are switched off right now.");
  if (stats.usedToday >= stats.cap) throw new ImageError("Smith's free picture allowance for everyone is used up for today. It resets at midnight Nigeria time. Offer the free Photo studio for sharpening, brightening and cropping meanwhile.");
  const mine = await sql<{ n: number }>`select count(*)::int as n from image_gen where user_id = ${userId} and ${today}`.execute(db);
  const used = mine.rows[0]?.n ?? 0;
  if (used >= PER_USER_DAILY) throw new ImageError(`This person has used all ${PER_USER_DAILY} of their AI pictures for today (drawing and editing share the same ${PER_USER_DAILY}). It resets at midnight Nigeria time. The free Photo studio (sharpen, brighten, crop) has no limit.`);
  return { userId, prompt, used };
}

function failure(r: { status: number; why: string }): ImageError {
  console.error("image generation failed", r.status, r.why);
  if (r.status === 429 || /limit|quota|neuron/i.test(r.why)) return new ImageError("The free image allowance for today has run out. Try again tomorrow.");
  if (/nsfw|safety|flagged|inappropriate|policy/i.test(r.why)) return new ImageError("The image model refused that description. Offer to do something different.");
  return new ImageError("The image service did not answer. Ask the person to try again in a moment.");
}

async function record(c: Checked, kind: string) {
  await sql`insert into image_gen (user_id, prompt) values (${c.userId}, ${`${kind}: ${c.prompt}`.slice(0, 300)})`.execute(db).catch(() => undefined);
}

/** Draws a new picture. FLUX.2 klein first (better detail and lettering), the older FLUX.1 as a fallback. */
export async function generateImage(rawPrompt: string, userId?: number, aspect: string = "square"): Promise<{ dataUrl: string; remaining: number }> {
  const c = await checkAllowed(rawPrompt, userId, "picture");
  const [w, h] = ASPECTS[(aspect in ASPECTS ? aspect : "square") as Aspect];
  const form = new FormData();
  form.append("prompt", c.prompt);
  form.append("width", String(w));
  form.append("height", String(h));
  let r = await run(MODEL_MAIN, { form }).catch((): { b64: null; status: number; why: string } => ({ b64: null, status: 0, why: "" }));
  if (!r.b64 && r.status !== 429) r = await run(MODEL_FALLBACK, { json: { prompt: c.prompt, steps: 8 } }).catch((): { b64: null; status: number; why: string } => ({ b64: null, status: 0, why: "" }));
  if (!r.b64) throw failure(r);
  await record(c, "draw");
  return { dataUrl: `data:image/jpeg;base64,${r.b64}`, remaining: Math.max(0, PER_USER_DAILY - c.used - 1) };
}

/** Edits the person's own photo from an instruction ("make it night", "remove the car", "turn it into a watercolour"). */
export async function editImage(instruction: string, photos: string[] | undefined, userId?: number, aspect?: string): Promise<{ dataUrl: string; remaining: number }> {
  if (!photos?.length) throw new ImageError("There is no photo in the person's message to edit. Ask them to attach the photo first.");
  const c = await checkAllowed(instruction, userId, "edit");
  const form = new FormData();
  form.append("prompt", c.prompt);
  let sizes = null as [number, number] | null;
  photos.slice(0, 2).forEach((url, i) => {
    const m = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url);
    if (!m || m[2].length > 2_400_000) throw new ImageError("That photo is too large or in a format Smith cannot edit. Ask the person to attach a smaller JPEG or PNG.");
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    form.append(`input_image_${i}`, new Blob([bytes], { type: m[1] }), `photo${i}.${m[1].split("/")[1] === "png" ? "png" : "jpg"}`);
    if (i === 0) {
      // Keep the photo's shape: read width and height from the file header when it is a JPEG or PNG.
      sizes = readSize(bytes);
    }
  });
  const target = aspect && aspect in ASPECTS ? ([...ASPECTS[aspect as Aspect]] as [number, number]) : sizes ? fitSize(sizes) : ([1024, 1024] as [number, number]);
  form.append("width", String(target[0]));
  form.append("height", String(target[1]));
  const r = await run(MODEL_MAIN, { form }).catch((): { b64: null; status: number; why: string } => ({ b64: null, status: 0, why: "" }));
  if (!r.b64) throw failure(r);
  await record(c, "edit");
  return { dataUrl: `data:image/jpeg;base64,${r.b64}`, remaining: Math.max(0, PER_USER_DAILY - c.used - 1) };
}

function readSize(b: Uint8Array): [number, number] | null {
  if (b[0] === 0x89 && b[1] === 0x50) return [(b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19], (b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]];
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return [(b[i + 7] << 8) | b[i + 8], (b[i + 5] << 8) | b[i + 6]];
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
  }
  return null;
}

/** Scales the photo's own size to about one megapixel, in multiples of 16, so the edit keeps its shape. */
function fitSize(s: [number, number]): [number, number] {
  const [w, h] = s;
  if (!(w > 0 && h > 0)) return [1024, 1024];
  const k = Math.sqrt(1_000_000 / (w * h));
  const snap = (v: number) => Math.min(1536, Math.max(256, Math.round((v * k) / 16) * 16));
  return [snap(w), snap(h)];
}
