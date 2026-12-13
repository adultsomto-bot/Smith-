import superjson from "superjson";
import { sql } from "kysely";
import { db } from "../../helpers/db";
import { ensureSchema } from "../../helpers/ensureSchema";
import { getEnv, listEnvNames } from "../../helpers/env";
import { getServerUserSession } from "../../helpers/getServerUserSession";
import type { SecretCheck, SystemInfo } from "./system_POST.schema";

const json = (body: unknown, status = 200) =>
  new Response(superjson.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const SECRETS: { name: string; what: string; required: boolean }[] = [
  { name: "DATABASE_URL", what: "Neon database connection", required: true },
  { name: "JWT_SECRET", what: "Signs sign-in sessions", required: true },
  { name: "SETUP_TOKEN", what: "Protects the one-time /setup page", required: false },
  { name: "GEMINI_API_KEY", what: "Google Gemini (main brain, search, voice notes)", required: true },
  { name: "GROQ_API_KEY", what: "Groq (fast backup)", required: false },
  { name: "OPENROUTER_API_KEY", what: "OpenRouter free models", required: false },
  { name: "NVIDIA_API_KEY", what: "NVIDIA free models", required: false },
  { name: "COHERE_API_KEY", what: "Cohere trial key", required: false },
  { name: "CLOUDFLARE_API_TOKEN", what: "Cloudflare Workers AI token", required: false },
  { name: "BROWSER_API_TOKEN", what: "Cloudflare token with Browser Run - Edit (screenshots)", required: false },
  { name: "CLOUDFLARE_ACCOUNT_ID", what: "Cloudflare account id for Workers AI", required: false },
  { name: "TAVILY_API_KEY", what: "Tavily web search (backup when Google search fails)", required: false },
  { name: "GITHUB_TOKEN", what: "Optional: raises the GitHub reading limit for the GitHub lookup tool (any free token, no permissions needed)", required: false },
  { name: "GOOGLE_CLIENT_ID", what: "Google sign-in for Calendar and Gmail (Connect Google)", required: false },
  { name: "GOOGLE_CLIENT_SECRET", what: "Google sign-in secret for Calendar and Gmail", required: false },
  { name: "BREVO_API_KEY", what: "Brevo email (reset codes, new sign-in alerts)", required: false },
  { name: "EMAIL_FROM_ADDRESS", what: "Verified sender address in Brevo", required: false },
];
const OPTIONAL_NAMES = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT", "SAMBANOVA_API_KEY", "MISTRAL_API_KEY", "GITHUB_MODELS_TOKEN", "HUGGINGFACE_API_KEY", "CHUTES_API_KEY"];
const KNOWN = new Set<string>([...SECRETS.map((s) => s.name), ...OPTIONAL_NAMES]);
const isKnown = (n: string) => KNOWN.has(n) || /^(GEMINI|GROQ|OPENROUTER|NVIDIA|COHERE|SAMBANOVA|MISTRAL|CLOUDFLARE|TAVILY|HUGGINGFACE|CHUTES)_API_KEY_[23]$/.test(n);

function guess(name: string): string | null {
  const first = name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").split("_")[0];
  if (!first) return null;
  const aliases: Record<string, string> = { NVIDA: "NVIDIA", MSTRL: "MISTRAL", GOOGLE: "GEMINI", CF: "CLOUDFLARE" };
  const key = aliases[first] ?? first;
  const hit = [...KNOWN].find((k) => k.startsWith(key + "_API_KEY"));
  const suffix = /(2|3)$/.test(name) ? `_${name.match(/(2|3)$/)![1]}` : "";
  return hit ? (hit.endsWith("_API_KEY") ? hit + suffix : hit) : null;
}

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin") return json({ message: "Admins only." }, 403);
  } catch {
    return json({ message: "Please sign in." }, 401);
  }
  try {
    await ensureSchema();
    const secrets: SecretCheck[] = SECRETS.map((s) => ({ ...s, state: getEnv(s.name) ? "set" : "missing" }));
    const names = listEnvNames();
    const unrecognised = names.filter((n) => !isKnown(n)).map((n) => ({ name: n, didYouMean: guess(n) }));
    const providerKeys = ["GEMINI", "GROQ", "OPENROUTER", "NVIDIA", "COHERE"].map((p) => ({
      provider: p.charAt(0) + p.slice(1).toLowerCase(),
      keys: [`${p}_API_KEY`, `${p}_API_KEY_2`, `${p}_API_KEY_3`].filter((n) => getEnv(n)).length,
    }));

    const one = async (q: ReturnType<typeof sql>) => {
      try {
        const r = await q.execute(db);
        return Number((r.rows[0] as Record<string, unknown>)?.n ?? 0);
      } catch {
        return 0;
      }
    };
    const [sizeBytes, users, syncedChatUsers, savedMemoryUsers, watchedPages, pushDevices, events] = await Promise.all([
      one(sql`select pg_database_size(current_database())::bigint as n`),
      one(sql`select count(*)::int as n from users`),
      one(sql`select count(*)::int as n from chat_sync`),
      one(sql`select count(*)::int as n from user_memories`),
      one(sql`select count(*)::int as n from page_watches`),
      one(sql`select count(*)::int as n from push_subscriptions`),
      one(sql`select count(*)::int as n from app_events`),
    ]);

    const rows = await db.selectFrom("appSettings").select(["key", "value"]).where("key", "in", ["cron.last", "vapidKeys", `browser:${new Date().toISOString().slice(0, 10)}:all`]).execute();
    let lastRunAt: number | null = null;
    let lastCron: string | null = null;
    try {
      const raw = rows.find((r) => r.key === "cron.last");
      if (raw) {
        const parsed = JSON.parse(raw.value);
        lastRunAt = Number(parsed.at) || null;
        lastCron = typeof parsed.cron === "string" ? parsed.cron : null;
      }
    } catch {
      // ignore
    }

    const out: SystemInfo = {
      secrets,
      unrecognised,
      providerKeys,
      database: { sizeMb: Math.round((sizeBytes / 1024 / 1024) * 10) / 10, users, syncedChatUsers, savedMemoryUsers, watchedPages, pushDevices, events },
      cron: { lastRunAt, lastCron },
      email: { configured: !!getEnv("BREVO_API_KEY") && !!getEnv("EMAIL_FROM_ADDRESS") },
      browser: {
        configured: !!getEnv("CLOUDFLARE_ACCOUNT_ID") && !!(getEnv("BROWSER_API_TOKEN") || getEnv("CLOUDFLARE_BROWSER_TOKEN") || getEnv("CLOUDFLARE_API_TOKEN")),
        usedToday: Number(rows.find((r) => r.key.startsWith("browser:"))?.value ?? 0) || 0,
        dailyCap: 60,
      },
      pushKeysReady: rows.some((r) => r.key === "vapidKeys") || (!!getEnv("VAPID_PUBLIC_KEY") && !!getEnv("VAPID_PRIVATE_KEY")),
      checkedAt: Date.now(),
    };
    return json(out);
  } catch (err) {
    console.error("system check failed", err);
    return json({ message: "Couldn't run the system check." }, 500);
  }
}
