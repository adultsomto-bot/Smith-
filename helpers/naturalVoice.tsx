// Natural-sounding speech from free server voices, with a daily allowance so it can never cost money.
import { sql } from "kysely";
import { db } from "./db";
import { getEnv } from "./env";

export type NaturalVoice = "female" | "male" | "boy" | "girl";

// Free allowances. Groq: about 100 requests a day. Cloudflare: 10,000 free "neurons" a day, shared with the chat models.
const GROQ_REQUESTS_PER_DAY = 85;
const CLOUDFLARE_NEURONS_PER_DAY = 3500;
const NEURONS_PER_CHAR = 1.37;
const CHARS_PER_USER_PER_DAY = 2400;

// Children: no free service offers real child voices, so the lightest adult voices are used and the phone raises
// their pitch a little while playing (see helpers/speakNatural.tsx).
const GROQ_VOICE: Record<NaturalVoice, string> = { female: "hannah", male: "daniel", boy: "austin", girl: "autumn" };
const CF_VOICE: Record<NaturalVoice, string> = { female: "asteria", male: "zeus", boy: "arcas", girl: "luna" };

/** Small touches that make speech sound less like reading: laughs become real laughs, stage words are dropped. */
function humanize(text: string, forGroq: boolean): string {
  let t = text.replace(/\s+/g, " ").trim();
  if (forGroq) {
    t = t.replace(/\b(ha(?:ha)+h?|he(?:he)+h?|lol)\b[!.]?/gi, "<chuckle>");
  } else {
    t = t.replace(/\b(ha(?:ha)+h?|he(?:he)+h?|lol)\b[!.]?/gi, "ha ha.");
  }
  return t.replace(/\*+|_{2,}|`+/g, "").replace(/\s*—\s*/g, ", ");
}

export type SpokenAudio = { bytes: ArrayBuffer; mime: string };

async function bump(key: string, by: number): Promise<number> {
  const r = await sql<{ value: string }>`
    insert into app_settings (key, value, updated_at) values (${key}, ${String(Math.round(by))}, now())
    on conflict (key) do update set value = ((app_settings.value)::int + ${Math.round(by)})::text, updated_at = now()
    returning value`.execute(db);
  return Number(r.rows[0]?.value ?? by);
}

async function refund(key: string, by: number) {
  try {
    await sql`update app_settings set value = greatest(0, (value)::int - ${Math.round(by)})::text where key = ${key}`.execute(db);
  } catch {
    // a failed refund only means a slightly smaller allowance for today
  }
}

function groqKeys(): string[] {
  return ["GROQ_API_KEY", "GROQ_API_KEY_2", "GROQ_API_KEY_3"].map((n) => getEnv(n)).filter((k): k is string => !!k);
}

async function groq(text: string, voice: NaturalVoice, key: string): Promise<SpokenAudio | null> {
  const res = await fetch("https://api.groq.com/openai/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "canopylabs/orpheus-v1-english", input: humanize(text, true), voice: GROQ_VOICE[voice], response_format: "wav" }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    console.error("groq tts", res.status, (await res.text()).slice(0, 200));
    return null;
  }
  return { bytes: await res.arrayBuffer(), mime: "audio/wav" };
}

async function cloudflare(text: string, voice: NaturalVoice): Promise<SpokenAudio | null> {
  const account = getEnv("CLOUDFLARE_ACCOUNT_ID");
  const token = getEnv("CLOUDFLARE_API_TOKEN");
  if (!account || !token) return null;
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/deepgram/aura-1`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: humanize(text, false), speaker: CF_VOICE[voice], encoding: "mp3" }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    console.error("cloudflare tts", res.status, (await res.text()).slice(0, 200));
    return null;
  }
  const type = res.headers.get("content-type") || "";
  if (type.includes("json")) {
    const data = (await res.json()) as { result?: { audio?: string } };
    const b64 = data.result?.audio;
    if (!b64) return null;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes: bytes.buffer, mime: "audio/mpeg" };
  }
  return { bytes: await res.arrayBuffer(), mime: type.startsWith("audio/") ? type : "audio/mpeg" };
}

/** Returns audio, or null when the free allowance for today is used up or no provider is available. */
export async function speakNaturally(userId: number, text: string, voice: NaturalVoice): Promise<SpokenAudio | null> {
  const day = new Date().toISOString().slice(0, 10);
  const userKey = `tts:${day}:u${userId}`;
  try {
    const used = await bump(userKey, text.length);
    if (used > CHARS_PER_USER_PER_DAY) {
      await refund(userKey, text.length);
      return null;
    }
  } catch (err) {
    console.error("voice budget check failed", err);
    return null;
  }

  let audio: SpokenAudio | null = null;

  const keys = groqKeys();
  if (keys.length > 0) {
    const groqKey = `tts:${day}:groq`;
    try {
      const n = await bump(groqKey, 1);
      if (n <= GROQ_REQUESTS_PER_DAY * keys.length) {
        for (const k of keys) {
          audio = await groq(text, voice, k).catch(() => null);
          if (audio) break;
        }
      }
      if (!audio) await refund(groqKey, 1);
    } catch (err) {
      console.error("groq tts failed", err);
    }
  }

  if (!audio && getEnv("CLOUDFLARE_API_TOKEN") && getEnv("CLOUDFLARE_ACCOUNT_ID")) {
    const cfKey = `tts:${day}:cf`;
    const cost = text.length * NEURONS_PER_CHAR;
    try {
      const n = await bump(cfKey, cost);
      if (n <= CLOUDFLARE_NEURONS_PER_DAY) audio = await cloudflare(text, voice).catch(() => null);
      if (!audio) await refund(cfKey, cost);
    } catch (err) {
      console.error("cloudflare tts failed", err);
    }
  }

  if (!audio) await refund(userKey, text.length);
  return audio;
}
