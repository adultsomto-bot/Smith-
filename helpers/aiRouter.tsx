// Backend-only: Smith's multi-provider router. It keeps a registry of FREE AI providers and models, picks the best
// available one for each task, falls back automatically, respects documented free limits and records real usage.
// API keys only ever come from server environment variables and are never returned to the browser.

import { sanitizeMemoryFact } from "./security";
import { sql } from "kysely";
import { db } from "./db";
import { getEnv } from "./env";
import type { ChatStreamEvent } from "../endpoints/chat_POST.schema";
import { LIVE_TOOLS, LIVE_TOOL_LABELS, isLiveTool, runLiveTool, serializeToolOutput, type ToolSource } from "./smithTools";
import {
  REMEMBER_DECLARATION,
  SEARCH_DECLARATION,
  geminiOnce,
  readEvents,
  runSearch,
  startGeminiReply,
  type GeminiKind,
} from "./geminiChat";

export type Task = "voice" | "stem" | "code" | "vision" | "documents" | "reasoning" | "general";
export const TASKS: Task[] = ["voice", "stem", "code", "vision", "documents", "reasoning", "general"];

type Msg = {
  role: "user" | "assistant";
  content: string;
  attachments?: { kind: "image" | "pdf" | "text"; name: string; mime: string; dataUrl?: string; text?: string }[];
};

export interface ModelDef {
  id: string;
  label: string;
  /** Context window in tokens (from the provider's model card). */
  ctx: number;
  vision: boolean;
  pdf: boolean;
  tools: boolean;
  /** Our own estimate of quality per task, 0 to 10. Only used to rank models, never shown as a benchmark. */
  scores: Partial<Record<Task, number>>;
}

export interface ProviderDef {
  id: string;
  name: string;
  site: string;
  keyPage: string;
  envKeys: string[];
  /** What the provider's own documentation says about its free access. */
  free: string;
  limits: { rpm?: number; rpd?: number; rpmonth?: number; tpm?: number };
  native?: boolean;
  /** False when the free terms are limited (trial, prototyping): the owner must switch it on deliberately. */
  defaultEnabled?: boolean;
  models: ModelDef[];
}

const model = (
  id: string,
  label: string,
  ctx: number,
  scores: ModelDef["scores"],
  extra: Partial<ModelDef> = {},
): ModelDef => ({ id, label, ctx, vision: false, pdf: false, tools: true, scores, ...extra });

export const PROVIDERS: ProviderDef[] = [
  {
    id: "gemini",
    name: "Google Gemini",
    site: "https://aistudio.google.com",
    keyPage: "https://aistudio.google.com/app/apikey",
    envKeys: ["GEMINI_API_KEY"],
    free: "Free tier in Google AI Studio with no card. Limits differ by model and change over time (see ai.google.dev/gemini-api/docs/rate-limits). Free-tier prompts may be used by Google to improve its products.",
    limits: {},
    native: true,
    models: [
      model("gemini-3-flash-preview", "Gemini 3 Flash", 1_000_000, { stem: 9, code: 9, reasoning: 9, vision: 9, documents: 9, general: 9, voice: 7 }, { vision: true, pdf: true }),
      model("gemini-flash-lite-latest", "Gemini Flash-Lite", 1_000_000, { stem: 5, code: 6, reasoning: 5, vision: 6, documents: 6, general: 6, voice: 9 }, { vision: true, pdf: true }),
      model("gemini-3.1-flash-lite", "Gemini 3.1 Flash-Lite", 1_000_000, { stem: 6, code: 6, reasoning: 6, vision: 6, documents: 6, general: 7, voice: 6 }, { vision: true, pdf: true }),
    ],
  },
  {
    id: "groq",
    name: "Groq",
    site: "https://groq.com",
    keyPage: "https://console.groq.com/keys",
    envKeys: ["GROQ_API_KEY"],
    free: "Free plan with rate limits per model (about 30 requests/minute and 1,000/day for gpt-oss models). Exact limits are shown in your Groq console under Limits.",
    limits: { rpm: 30, rpd: 1000, tpm: 8000 },
    models: [
      model("openai/gpt-oss-120b", "GPT-OSS 120B", 131_072, { stem: 8, code: 8, reasoning: 8, general: 7, voice: 8 }),
      model("openai/gpt-oss-20b", "GPT-OSS 20B", 131_072, { stem: 6, code: 6, reasoning: 6, general: 6, voice: 9 }),
    ],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    site: "https://openrouter.ai",
    keyPage: "https://openrouter.ai/settings/keys",
    envKeys: ["OPENROUTER_API_KEY"],
    free: "Only models whose id ends in :free. Documented limit: 20 requests/minute and 50 requests/day without purchased credits. Smith never calls a model without :free.",
    limits: { rpm: 20, rpd: 50 },
    defaultEnabled: false,
    models: [
      model("nvidia/nemotron-3-ultra-550b-a55b:free", "Nemotron 3 Ultra (free)", 131_072, { stem: 8, code: 7, reasoning: 8, general: 7, voice: 2 }),
      model("google/gemma-4-31b-it:free", "Gemma 4 31B (free)", 131_072, { stem: 6, code: 6, reasoning: 6, general: 6, voice: 4 }),
    ],
  },
  {
    id: "sambanova",
    name: "SambaNova Cloud",
    site: "https://cloud.sambanova.ai",
    keyPage: "https://cloud.sambanova.ai/apis",
    envKeys: ["SAMBANOVA_API_KEY"],
    free: "SambaNova's docs describe a free tier (20 requests/day) but a real test returned HTTP 402 asking for a payment method, so it is off and cannot be used for free right now.",
    limits: { rpm: 20, rpd: 20 },
    defaultEnabled: false,
    models: [
      model("gpt-oss-120b", "GPT-OSS 120B", 131_072, { stem: 8, code: 8, reasoning: 8, general: 7, voice: 7 }),
      model("gemma-4-31B-it", "Gemma 4 31B", 131_072, { stem: 6, code: 6, reasoning: 6, general: 6, voice: 7 }),
    ],
  },
  {
    id: "cloudflare",
    name: "Cloudflare Workers AI",
    site: "https://developers.cloudflare.com/workers-ai/",
    keyPage: "https://dash.cloudflare.com/profile/api-tokens",
    envKeys: ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"],
    free: "10,000 Neurons per day free; after that requests fail until 00:00 UTC (developers.cloudflare.com/workers-ai/platform/pricing). Needs your Account ID and an API token with Workers AI access.",
    limits: {},
    models: [
      model("@cf/openai/gpt-oss-120b", "GPT-OSS 120B", 131_072, { stem: 7, code: 7, reasoning: 7, general: 6, voice: 5 }),
      model("@cf/meta/llama-3.3-70b-instruct-fp8-fast", "Llama 3.3 70B (fast)", 24_000, { stem: 5, code: 6, reasoning: 5, general: 6, voice: 7 }),
    ],
  },
  {
    id: "cohere",
    name: "Cohere",
    site: "https://cohere.com",
    keyPage: "https://dashboard.cohere.com/api-keys",
    envKeys: ["COHERE_API_KEY"],
    free: "Trial keys are free but limited to 1,000 API calls a month and 20 requests/minute. Trial keys are not meant for production, so this provider stays off until you switch it on.",
    limits: { rpm: 20, rpmonth: 1000 },
    defaultEnabled: false,
    models: [model("command-a-03-2025", "Command A", 256_000, { stem: 5, code: 6, reasoning: 6, general: 6, voice: 5 })],
  },
  {
    id: "mistral",
    name: "Mistral",
    site: "https://mistral.ai",
    keyPage: "https://console.mistral.ai/api-keys",
    envKeys: ["MISTRAL_API_KEY"],
    free: "Free API tier: 1 request per second, 500,000 tokens per minute and 1 billion tokens per month (help.mistral.ai). Mistral describes it as for trying and exploring, and recommends upgrading for production, so it stays off until you switch it on.",
    limits: { rpm: 60 },
    defaultEnabled: false,
    models: [
      model("mistral-large-latest", "Mistral Large", 131_072, { stem: 8, code: 8, reasoning: 8, general: 8, voice: 5 }),
      model("mistral-small-latest", "Mistral Small", 131_072, { stem: 6, code: 7, reasoning: 6, vision: 7, general: 7, voice: 8 }, { vision: true }),
    ],
  },
  {
    id: "nvidia",
    name: "NVIDIA NIM",
    site: "https://build.nvidia.com",
    keyPage: "https://build.nvidia.com/settings/api-keys",
    envKeys: ["NVIDIA_API_KEY"],
    free: "Free hosted API for development and prototyping, about 40 requests/minute (reported by developers; read NVIDIA's terms before relying on it). On automatically once NVIDIA_API_KEY is set.",
    limits: { rpm: 40 },
    models: [
      model("minimaxai/minimax-m3.1-flash", "MiniMax M3.1 Flash", 131_072, { stem: 6, code: 6, reasoning: 6, general: 6, voice: 6 }),
      model("nvidia/nemotron-3.5-super-vl-120b-a12b", "Nemotron 3.5 Super VL", 131_072, { stem: 8, code: 7, reasoning: 8, vision: 7, general: 7, voice: 3 }, { vision: true }),
      model("mistralai/mistral-large-4-1t-a52b", "Mistral Large 4", 131_072, { stem: 7, code: 7, reasoning: 7, general: 7, voice: 4 }),
    ],
  },
  {
    id: "github",
    name: "GitHub Models",
    site: "https://github.com/marketplace/models",
    keyPage: "https://github.com/settings/tokens",
    envKeys: ["GITHUB_MODELS_TOKEN"],
    free: "Free for prototyping with any GitHub account, rate-limited per model (roughly 15 requests/minute and 150 to 1,000 requests/day, reported by developers). Use a token with the 'models' permission. Real tests from the Worker returned a plain OK instead of an AI answer (HTTP 200) and the older address no longer exists, so it stays off until that is understood.",
    limits: { rpm: 15, rpd: 150 },
    defaultEnabled: false,
    models: [
      model("openai/gpt-4o", "GPT-4o", 128_000, { stem: 8, code: 8, reasoning: 7, vision: 8, general: 8, voice: 6 }, { vision: true }),
      model("openai/gpt-4o-mini", "GPT-4o mini", 128_000, { stem: 6, code: 7, reasoning: 6, vision: 6, general: 7, voice: 8 }, { vision: true }),
      model("meta/Llama-3.3-70B-Instruct", "Llama 3.3 70B", 128_000, { stem: 7, code: 7, reasoning: 7, general: 7, voice: 6 }),
    ],
  },
  {
    id: "huggingface",
    name: "Hugging Face",
    site: "https://huggingface.co",
    keyPage: "https://huggingface.co/settings/tokens",
    envKeys: ["HUGGINGFACE_API_KEY"],
    free: "Hugging Face's router answered HTTP 402 asking for pre-paid credits (or a PRO subscription) on a real test, so it cannot be used for free right now and stays off.",
    limits: { rpm: 20 },
    defaultEnabled: false,
    models: [
      model("meta-llama/Llama-3.3-70B-Instruct", "Llama 3.3 70B", 128_000, { stem: 7, code: 7, reasoning: 7, general: 7, voice: 6 }),
      model("Qwen/Qwen2.5-72B-Instruct", "Qwen 2.5 72B", 32_768, { stem: 7, code: 8, reasoning: 7, general: 7, voice: 5 }),
    ],
  },
  {
    id: "chutes",
    name: "Chutes",
    site: "https://chutes.ai",
    keyPage: "https://chutes.ai/app/api",
    envKeys: ["CHUTES_API_KEY"],
    free: "A real test returned HTTP 402 (payment or balance needed), so it is off and cannot be used for free right now.",
    limits: { rpm: 20 },
    defaultEnabled: false,
    models: [
      model("Qwen/Qwen3.8-27B-TEE", "Qwen3.8 27B", 131_072, { stem: 7, code: 7, reasoning: 7, general: 7, voice: 6 }),
      model("zai-org/GLM-5.1-TEE", "GLM 5.1", 131_072, { stem: 8, code: 8, reasoning: 8, general: 7, voice: 4 }),
      model("google/gemma-4-31B-turbo-TEE", "Gemma 4 31B turbo", 131_072, { stem: 6, code: 6, reasoning: 6, general: 6, voice: 7 }),
    ],
  },
];

export const findProvider = (id: string) => PROVIDERS.find((p) => p.id === id) ?? null;

// ---------------------------------------------------------------- keys (server environment only)

const env = (name: string) => (getEnv(name) ?? "").trim();
export const providerReady = (p: ProviderDef) => p.envKeys.every((k) => !!env(k));

/** Every key connected for a provider: NAME, NAME_2 and NAME_3. Extra keys are optional and never replace the first. */
const apiKeys = (p: ProviderDef): string[] => {
  const first = p.envKeys[0];
  return [first, `${first}_2`, `${first}_3`].map(env).filter(Boolean);
};
const keyTurn = new Map<string, number>();

function maskedKey(p: ProviderDef): string | null {
  const list = apiKeys(p);
  if (!list.length) return null;
  return list.map((v) => `••••${v.length >= 12 ? v.slice(-4) : ""}`).join(" + ");
}

function baseUrl(p: ProviderDef): string | null {
  switch (p.id) {
    case "groq": return "https://api.groq.com/openai/v1";
    case "openrouter": return "https://openrouter.ai/api/v1";
    case "sambanova": return "https://api.sambanova.ai/v1";
    case "cohere": return "https://api.cohere.ai/compatibility/v1";
    case "nvidia": return "https://integrate.api.nvidia.com/v1";
    case "mistral": return "https://api.mistral.ai/v1";
    case "github": return "https://models.github.ai/inference";
    case "huggingface": return "https://router.huggingface.co/v1";
    case "chutes": return "https://llm.chutes.ai/v1";
    case "cloudflare": {
      const id = env("CLOUDFLARE_ACCOUNT_ID");
      return /^[a-f0-9]{16,64}$/i.test(id) ? `https://api.cloudflare.com/client/v4/accounts/${id}/ai/v1` : null;
    }
    default: return null;
  }
}

// ---------------------------------------------------------------- owner settings (stored in app_settings)

type Cfg = Map<string, string>;
let cfgCache: { at: number; map: Cfg } | null = null;

async function loadCfg(fresh = false): Promise<Cfg> {
  if (!fresh && cfgCache && Date.now() - cfgCache.at < 8000) return cfgCache.map;
  try {
    const rows = await db.selectFrom("appSettings").select(["key", "value"]).where("key", "like", "ai.%").execute();
    cfgCache = { at: Date.now(), map: new Map(rows.map((r) => [r.key, r.value])) };
    for (const [k, v] of cfgCache.map) {
      if (!k.startsWith("ai.cool.")) continue;
      const until = Number(v);
      if (Number.isFinite(until)) sharedCool.set(k.slice(8), until);
    }
    return cfgCache.map;
  } catch (err) {
    console.error("ai settings read failed", err);
    return cfgCache?.map ?? new Map();
  }
}

export async function setAiSetting(key: string, value: string) {
  await db
    .insertInto("appSettings")
    .values({ key, value, updatedAt: new Date() })
    .onConflict((oc) => oc.column("key").doUpdateSet({ value, updatedAt: new Date() }))
    .execute();
  cfgCache = null;
}

// ---------------------------------------------------------------- per-model health checks

export type ModelHealth = { at: number; ok: boolean; status: number | null; ms: number; msg: string };
/** A model whose latest check failed is left out of routing this long, or until a later check passes. */
const BROKEN_FOR_MS = 12 * 3600_000;

function modelHealthMap(cfg: Cfg, p: ProviderDef): Record<string, ModelHealth> {
  try {
    return JSON.parse(cfg.get(`ai.p.${p.id}.modelHealth`) ?? "{}") ?? {};
  } catch {
    return {};
  }
}
const isBroken = (cfg: Cfg, p: ProviderDef, m: ModelDef) => {
  const h = modelHealthMap(cfg, p)[m.id];
  return !!h && !h.ok && Date.now() - h.at < BROKEN_FOR_MS;
};

const flag = (cfg: Cfg, key: string, fallback: boolean) => (cfg.has(key) ? cfg.get(key) === "true" : fallback);
const providerEnabled = (cfg: Cfg, p: ProviderDef) => flag(cfg, `ai.p.${p.id}.enabled`, p.defaultEnabled !== false);
const modelEnabled = (cfg: Cfg, p: ProviderDef, m: ModelDef) => flag(cfg, `ai.m.${p.id}/${m.id}.enabled`, true);
const providerPriority = (cfg: Cfg, p: ProviderDef, index: number) => {
  const n = Number(cfg.get(`ai.p.${p.id}.priority`));
  return Number.isInteger(n) && n >= 1 && n <= 9 ? n : Math.min(9, index + 1);
};

// ---------------------------------------------------------------- health, quota and usage log

// Cool-downs are remembered per server instance and also saved in the settings table, so when many people use Smith
// at once and one server instance finds that a provider is out of quota, every other instance learns it within seconds
// instead of each one wasting a request to find out.
const cooling = new Map<string, number>();
const sharedCool = new Map<string, number>();
const coolUntil = (k: string) => Math.max(cooling.get(k) ?? 0, sharedCool.get(k) ?? 0);
const isCool = (k: string) => coolUntil(k) > Date.now();
const coolFor = (k: string, ms: number) => {
  const until = Date.now() + ms;
  cooling.set(k, until);
  if (ms >= 30_000 && (sharedCool.get(k) ?? 0) < until - 5000) {
    sharedCool.set(k, until);
    setAiSetting(`ai.cool.${k}`, String(until)).catch((err) => console.error("cooldown save failed", err));
  }
};
const uncool = (k: string) => {
  cooling.delete(k);
  if (sharedCool.has(k)) {
    sharedCool.delete(k);
    setAiSetting(`ai.cool.${k}`, "0").catch(() => undefined);
  }
};
const coolLeft = (k: string) => Math.max(0, Math.round((coolUntil(k) - Date.now()) / 1000));

// Rough tokens-per-minute tracking, so providers with small per-minute allowances (Groq) are skipped
// before they refuse the request, instead of after.
const tpmWindow = new Map<string, { t: number; tok: number }[]>();
const tpmUsed = (id: string) => {
  const cut = Date.now() - 60_000;
  const list = (tpmWindow.get(id) ?? []).filter((x) => x.t > cut);
  tpmWindow.set(id, list);
  return list.reduce((s, x) => s + x.tok, 0);
};
const noteTokens = (id: string, tok: number) => void tpmWindow.set(id, [...(tpmWindow.get(id) ?? []), { t: Date.now(), tok }]);

function penalize(p: ProviderDef, modelId: string, status: number, retryAfter?: number) {
  if (status === 429) coolFor(`p:${p.id}`, Math.min(600, Math.max(30, retryAfter ?? 60)) * 1000);
  else if (status === 401 || status === 402 || status === 403) coolFor(`p:${p.id}`, 600_000);
  else if (status === 400 || status === 404 || status === 413 || status === 422) coolFor(`m:${p.id}/${modelId}`, 600_000);
  else coolFor(`p:${p.id}`, 120_000);
}

const errorKind = (status: number | null) =>
  status === 429 ? "rate_limit" : status === 401 || status === 402 || status === 403 ? "auth_or_quota" : status === null || status === 0 ? "network" : status >= 500 ? "server" : "rejected";

function logAi(e: { userId: number | null; provider: string; model: string; task: string; routing?: string; ok: boolean; status: number | null; ms: number | null; fallback: boolean }) {
  void db
    .insertInto("aiEvents")
    .values({
      userId: e.userId,
      provider: e.provider,
      model: e.model,
      task: e.task,
      routing: e.routing ?? "auto",
      ok: e.ok,
      status: e.status,
      errorKind: e.ok ? null : errorKind(e.status),
      latencyMs: e.ms,
      fallback: e.fallback,
    })
    .execute()
    .catch((err) => console.error("ai log failed", err));
}

/** Records that a question got no answer at all because every provider failed or none was available. */
export function logChatFailure(userId: number, task: string, anyTried: boolean) {
  logAi({ userId, provider: "none", model: anyTried ? "all-providers-failed" : "no-provider", task, routing: "auto", ok: false, status: 503, ms: null, fallback: false });
}

let usageCache: { at: number; map: Map<string, { today: number; month: number }> } | null = null;

async function usageCounts(fresh = false) {
  if (!fresh && usageCache && Date.now() - usageCache.at < 30_000) return usageCache.map;
  const now = new Date();
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const map = new Map<string, { today: number; month: number }>();
  try {
    const rows = await sql<{ provider: string; today: number; month: number }>`
      select provider,
        count(*) filter (where created_at >= ${day})::int as today,
        count(*)::int as month
      from ai_events
      where created_at >= ${month} and routing <> 'test' and status is not null
      group by provider`.execute(db);
    for (const r of rows.rows) map.set(r.provider, { today: r.today, month: r.month });
  } catch (err) {
    console.error("ai usage read failed", err);
  }
  usageCache = { at: Date.now(), map };
  return map;
}

// Recent health (last hour of real traffic): used to rank providers by how well they are actually working right
// now, and shown on the admin dashboard.
type Health = { ok: number; fail: number; avgMs: number };
let healthCache: { at: number; map: Map<string, Health> } | null = null;

async function healthCounts(fresh = false): Promise<Map<string, Health>> {
  if (!fresh && healthCache && Date.now() - healthCache.at < 45_000) return healthCache.map;
  const map = new Map<string, Health>();
  try {
    const since = new Date(Date.now() - 60 * 60_000);
    const rows = await sql<{ provider: string; ok: number; fail: number; avgms: number | null }>`
      select provider,
        count(*) filter (where ok)::int as ok,
        count(*) filter (where not ok)::int as fail,
        avg(latency_ms) filter (where ok)::float as avgms
      from ai_events
      where created_at >= ${since} and routing <> 'test' and status is not null
      group by provider`.execute(db);
    for (const r of rows.rows) map.set(r.provider, { ok: r.ok, fail: r.fail, avgMs: Math.round(r.avgms ?? 0) });
  } catch (err) {
    console.error("ai health read failed", err);
  }
  healthCache = { at: Date.now(), map };
  return map;
}

/** Points taken off a provider's rank for recent failures and slowness. Needs a few calls before it counts. */
function healthPenalty(h: Health | undefined, task: Task): number {
  if (!h) return 0;
  const total = h.ok + h.fail;
  let penalty = 0;
  if (total >= 3) penalty += (h.fail / total) * 30;
  if (h.ok >= 2 && h.avgMs > 0) {
    const quick = task === "voice" || task === "general";
    penalty += quick ? Math.min(8, h.avgMs / 1500) : Math.min(3, h.avgMs / 4000);
  }
  return penalty;
}

// ---------------------------------------------------------------- OpenAI-compatible providers

const MAX_TOOL_ROUNDS = 3;
const MAX_RUNTIME_MS = 4 * 60 * 1000;

function plainSchema(s: any): any {
  if (Array.isArray(s)) return s.map(plainSchema);
  if (!s || typeof s !== "object") return s;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === "additionalProperties" || k === "strict" || k === "$schema") continue;
    if (k === "type" && Array.isArray(v)) {
      out.type = v.find((t) => t !== "null") ?? "string";
      continue;
    }
    out[k] = plainSchema(v);
  }
  return out;
}

function compatTools(withSearch: boolean) {
  const list = (LIVE_TOOLS as any[]).map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: plainSchema(t.parameters) },
  }));
  list.push({ type: "function", function: REMEMBER_DECLARATION });
  if (withSearch) list.push({ type: "function", function: SEARCH_DECLARATION });
  return list;
}

function compatMessages(instructions: string, messages: Msg[], vision: boolean) {
  const out: any[] = [{ role: "system", content: instructions }];
  for (const m of messages) {
    if (m.role === "assistant") {
      if (m.content.trim()) out.push({ role: "assistant", content: m.content });
      continue;
    }
    const images: any[] = [];
    const texts: string[] = [];
    for (const a of m.attachments ?? []) {
      if (a.kind === "image" && a.dataUrl && vision) images.push({ type: "image_url", image_url: { url: a.dataUrl } });
      else if (a.kind === "text" && a.text != null) texts.push(`Attached file "${a.name}":\n\n${a.text}`);
      else texts.push(`(The user attached "${a.name}", which you cannot view in this chat.)`);
    }
    const ask = m.content.trim()
      ? m.content
      : images.length
        ? "(The user sent the attached image with no message. Describe it, read out any text in it and suggest what to do with it.)"
        : texts.length
          ? "(The user sent the attached file with no message. Summarise it and list the key points.)"
          : "(no text)";
    const text = [...texts, ask].join("\n\n");
    out.push({ role: "user", content: images.length ? [...images, { type: "text", text }] : text });
  }
  return out;
}

type Opened = { res: Response } | { failed: number; retryAfter?: number };

/**
 * Some free providers (NVIDIA especially) send the response headers at once and then queue the actual answer.
 * This waits for the first piece of the answer, so a stuck provider is skipped instead of freezing the chat.
 */
async function primeStream(res: Response, ms: number, abort: () => void): Promise<Response | null> {
  const reader = res.body!.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const first = await Promise.race([
    reader.read(),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), ms);
    }),
  ]);
  clearTimeout(timer);
  if (first === null || first.done) {
    abort();
    try {
      await reader.cancel();
    } catch {
      // already closed
    }
    return null;
  }
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(first.value);
    },
    async pull(c) {
      const n = await reader.read();
      if (n.done) c.close();
      else c.enqueue(n.value);
    },
    cancel() {
      return reader.cancel();
    },
  });
  return new Response(stream, { headers: res.headers });
}

async function openCompat(p: ProviderDef, base: string, modelId: string, messages: any[], tools: any[], maxTokens: number, signal: AbortSignal, key: string): Promise<Opened> {
  // A provider that does not start answering within 25 seconds is treated as down, so the next one can take over.
  const ctl = new AbortController();
  signal.addEventListener("abort", () => ctl.abort());
  const timer = setTimeout(() => ctl.abort(), 25_000);
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      signal: ctl.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
        ...(p.id === "openrouter" ? { "X-Title": "Smith" } : {}),
        ...(p.id === "github" ? { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" } : {}),
      },
      body: JSON.stringify({
        model: modelId,
        messages,
        stream: true,
        max_tokens: maxTokens,
        ...(tools.length ? { tools, tool_choice: "auto" } : {}),
      }),
    });
    if (res.ok && res.body) {
      const primed = await primeStream(res, 20_000, () => ctl.abort());
      return primed ? { res: primed } : { failed: 504 };
    }
    let detail = "";
    try {
      detail = (await res.text()).slice(0, 200);
    } catch {
      // ignore
    }
    console.error(`${p.id} ${modelId} answered ${res.status}: ${detail}`);
    const ra = Number(res.headers.get("retry-after"));
    return { failed: res.status, retryAfter: Number.isFinite(ra) && ra > 0 ? ra : undefined };
  } catch (err) {
    if ((err as { name?: string } | null)?.name !== "AbortError") console.error(`${p.id} request failed`, err);
    return { failed: 0 };
  } finally {
    clearTimeout(timer);
  }
}

const SUPER: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "−": "⁻", n: "ⁿ", i: "ⁱ" };
const SUBS: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "−": "₋" };
const MATH_WORDS: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  times: "×", cdot: "·", div: "÷", pm: "±", mp: "∓", leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠", approx: "≈", sim: "∼", equiv: "≡", infty: "∞",
  to: "→", rightarrow: "→", leftarrow: "←", leftrightarrow: "↔", Rightarrow: "⇒", Leftarrow: "⇐", implies: "⇒", iff: "⇔", sum: "Σ", prod: "∏", int: "∫", partial: "∂", nabla: "∇",
  circ: "°", degree: "°", ldots: "…", dots: "…", cdots: "⋯", angle: "∠", in: "∈", propto: "∝", hbar: "ħ", ell: "ℓ", perp: "⊥", parallel: "∥", therefore: "∴", because: "∵", quad: " ", qquad: " ", displaystyle: "", textstyle: "", scriptstyle: "", limits: "", nolimits: "",
};
const script = (s: string, map: Record<string, string>, mark: string) => {
  const t = s.trim();
  return t && [...t].every((c) => map[c]) ? [...t].map((c) => map[c]).join("") : `${mark}(${t})`;
};
const simple = (s: string) => (/^[\w.]+$/.test(s.trim()) ? s.trim() : `(${s.trim()})`);

/** Turns LaTeX in one line of a reply into plain text with Unicode symbols, because Smith's screen does not draw LaTeX. */
export function plainMath(line: string): string {
  if (!/\\|\^\{|_\{/.test(line)) return line;
  let s = line.replace(/\\\[|\\\]|\\\(|\\\)/g, "").replace(/\$\$/g, "");
  for (let i = 0; i < 4; i++) {
    s = s.replace(/\\(?:text|mathrm|mathbf|mathit|textbf|operatorname|boxed|underline|overline|vec|hat|bar)\s*\{([^{}]*)\}/g, "$1");
  }
  s = s.replace(/\^\{?\\circ\}?/g, "°");
  s = s.replace(/\^\{([^{}]*)\}/g, (_, a) => script(a, SUPER, "^")).replace(/\^([0-9n])/g, (_, a) => SUPER[a]);
  s = s.replace(/_\{([^{}]*)\}/g, (_, a) => script(a, SUBS, "_")).replace(/_([0-9])/g, (_, a) => SUBS[a]);
  for (let i = 0; i < 4; i++) {
    s = s.replace(/\\(?:text|mathrm|mathbf|mathit|textbf|operatorname|boxed|underline|overline|vec|hat|bar)\s*\{([^{}]*)\}/g, "$1");
  }
  for (let i = 0; i < 5; i++) {
    s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, (_, a) => `√${simple(a)}`);
    s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a, b) => `${simple(a)}/${simple(b)}`);
  }
  s = s.replace(/\\sqrt\s*(\w)/g, "√$1");
  s = s.replace(/\\(?:left|right|bigg?|Bigg?)(?![a-zA-Z])\s*/g, "");
  s = s.replace(/\\([a-zA-Z]+)/g, (m, name) => MATH_WORDS[name] ?? m);
  s = s.replace(/\\[,;:! ]/g, " ").replace(/\\([{}%&#_$])/g, "$1");
  if (s !== line) s = s.replace(/\$([^$\n]+)\$/g, "$1").replace(/ {2,}/g, " ");
  return s;
}

function compatResponse(args: {
  p: ProviderDef;
  base: string;
  modelId: string;
  messages: any[];
  tools: any[];
  maxTokens: number;
  first: Response;
  controller: AbortController;
  geminiKey: string;
  /** Web search is allowed for this reply (works without a Gemini key through the backup searches). */
  searchOn?: boolean;
  key: string;
  userId: number;
  /** The photos in the person's latest message, for the picture-editing tool. */
  userImages?: string[];
  /** Opens another provider to finish a reply that was cut off. Returns null when nobody else can. */
  recover?: (messages: any[]) => Promise<Response | null>;
}): Response {
  const { p, base, modelId, tools, maxTokens, controller, geminiKey, key } = args;
  const searchOn = args.searchOn ?? !!geminiKey;
  const encoder = new TextEncoder();
  const startedAt = Date.now();
  let cancelled = false;
  let toolsUsed = false;

  const body = new ReadableStream<Uint8Array>({
    async start(sc) {
      const send = (event: ChatStreamEvent) => {
        if (cancelled) return;
        try {
          sc.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          cancelled = true;
          controller.abort();
        }
      };
      const messages = [...args.messages];
      let res = args.first;
      let sawText = false;
      let wrote = false;
      let gap = false;
      let finish = "";
      // Lines that contain LaTeX are held until they are complete and then converted to plain text; everything else streams at once.
      let mathBuf = "";
      let fenced = false;
      const trackFence = (t: string) => {
        if (((t.match(/```/g) ?? []).length & 1) === 1) fenced = !fenced;
      };
      const writeMath = (final: boolean) => {
        if (!mathBuf) return;
        if (!final && !/\\|\^\{|_\{/.test(mathBuf)) {
          const raw = mathBuf;
          mathBuf = "";
          trackFence(raw);
          send({ type: "delta", text: raw });
          return;
        }
        const cut = final ? mathBuf.length : mathBuf.lastIndexOf("\n") + 1;
        if (cut === 0) return;
        const piece = mathBuf.slice(0, cut);
        mathBuf = mathBuf.slice(cut);
        const out = piece
          .split(/(?<=\n)/)
          .map((ln) => {
            const keep = fenced || ln.includes("`");
            trackFence(ln);
            return keep ? ln : plainMath(ln);
          })
          .join("");
        send({ type: "delta", text: out });
      };
      const sources = new Map<string, ToolSource>();
      const addSources = (list: ToolSource[]) => {
        for (const s of list) if (s.url && !sources.has(s.url)) sources.set(s.url, { ...s, title: s.title || s.url });
      };

      try {
        for (let round = 0; ; round++) {
          let text = "";
          const calls = new Map<number, { id: string; name: string; args: string }>();
          let recoveries = 0;
          for (;;) {
            try {
              for await (const chunk of readEvents(res)) {
                if (cancelled || Date.now() - startedAt > MAX_RUNTIME_MS) break;
                if (chunk?.error) throw new Error(String(chunk.error?.message ?? "provider error"));
                const choice = chunk?.choices?.[0];
                const delta = choice?.delta;
                if (typeof delta?.content === "string" && delta.content) {
                  if (gap) {
                    gap = false;
                    send({ type: "delta", text: "\n\n" });
                  }
                  text += delta.content;
                  sawText = true;
                  if (!wrote) {
                    wrote = true;
                    send({ type: "status", status: "writing" });
                  }
                  mathBuf += delta.content;
                  writeMath(false);
                }
                for (const tc of delta?.tool_calls ?? []) {
                  const i = typeof tc.index === "number" ? tc.index : 0;
                  const cur = calls.get(i) ?? { id: "", name: "", args: "" };
                  if (tc.id) cur.id = tc.id;
                  if (tc.function?.name) cur.name = tc.function.name;
                  if (tc.function?.arguments) cur.args += tc.function.arguments;
                  calls.set(i, cur);
                }
                if (choice?.finish_reason) finish = choice.finish_reason;
              }
              break;
            } catch (err) {
              // The provider dropped the connection part-way. If some text already reached the person and no tool
              // call is half-finished, ask another provider to carry on from exactly that point.
              if (cancelled || !args.recover || recoveries >= 2 || !text.trim() || calls.size > 0) throw err;
              recoveries += 1;
              console.error(`${p.id} cut off, recovering`, err);
              const next = await args.recover([
                ...messages,
                { role: "assistant", content: text },
                { role: "user", content: "Your previous reply was cut off by a connection problem. Continue it from exactly where it stopped. Do not repeat or summarise anything already written, do not apologise and do not start over." },
              ]);
              if (!next) throw err;
              res = next;
              finish = "";
            }
          }
          writeMath(true);
          if (cancelled) return;

          const list = Array.from(calls.entries()).filter(([, c]) => c.name);
          if (list.length === 0 || round >= MAX_TOOL_ROUNDS) break;

          const labels = new Set<string>();
          for (const [, c] of list) {
            if (c.name === "search_web") {
              let q = "";
              try {
                q = String(JSON.parse(c.args || "{}").query ?? "");
              } catch {
                // ignore
              }
              send({ type: "status", status: "searching", query: q.slice(0, 200) });
            } else if (isLiveTool(c.name)) labels.add(LIVE_TOOL_LABELS[c.name] ?? "Looking that up");
          }
          if (labels.size) send({ type: "status", status: "fetching", label: Array.from(labels).join(" and ").slice(0, 120) });
          wrote = false;

          const toolsUsedBefore = toolsUsed;
          if (list.some(([, x]) => x.name !== "remember")) toolsUsed = true;
          const results = await Promise.all(
            list.map(async ([i, c]) => {
              const id = c.id || `call_${i}`;
              let parsed: any = {};
              try {
                parsed = JSON.parse(c.args || "{}");
              } catch {
                // malformed arguments
              }
              let output: string;
              if (c.name === "remember") {
                const fact = toolsUsedBefore || list.some(([, x]) => x.name !== "remember") ? null : sanitizeMemoryFact(parsed.fact);
                if (fact) send({ type: "memory", fact });
                output = JSON.stringify(fact ? { saved: true } : { saved: false });
              } else if (c.name === "search_web" && searchOn) {
                const found = await runSearch(geminiKey, String(parsed.query ?? ""));
                addSources(found.sources);
                output = serializeToolOutput(found.output);
              } else if (isLiveTool(c.name)) {
                const outcome = await runLiveTool(c.name, parsed, { userId: args.userId, images: args.userImages });
                if (outcome.sources) addSources(outcome.sources);
                for (const img of outcome.images ?? []) send({ type: "image", id: crypto.randomUUID(), dataUrl: img.dataUrl, caption: img.caption, url: img.url });
                output = serializeToolOutput(outcome.output);
              } else {
                output = JSON.stringify({ error: "That tool is not available." });
              }
              return { id, name: c.name, args: c.args || "{}", output };
            }),
          );
          if (cancelled) return;

          messages.push({
            role: "assistant",
            content: text || null,
            tool_calls: results.map((r) => ({ id: r.id, type: "function", function: { name: r.name, arguments: r.args } })),
          });
          for (const r of results) messages.push({ role: "tool", tool_call_id: r.id, content: r.output });
          if (sawText) gap = true;

          const next = await openCompat(p, base, modelId, messages, tools, maxTokens, controller.signal, key);
          if ("failed" in next) {
            send({ type: "error", message: "Smith is very busy right now. Please try again in a minute." });
            return;
          }
          res = next.res;
        }

        if (!sawText) send({ type: "delta", text: "Sorry, I couldn't put an answer together that time. Please try again." });
        if (sources.size) send({ type: "sources", sources: Array.from(sources.values()).slice(0, 12) });
        send({ type: "done", incomplete: finish === "length" });
      } catch (err) {
        console.error(`${p.id} stream failed`, err);
        send({ type: "error", message: "The connection dropped while Smith was writing." });
      } finally {
        try {
          sc.close();
        } catch {
          // already closed
        }
      }
    },
    cancel() {
      cancelled = true;
      controller.abort();
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

// ---------------------------------------------------------------- the router

export interface RouteOptions {
  userId: number;
  /** Photos from the person's latest message (data URLs), for editing. */
  userImages?: string[];
  task: Task;
  /** Builds Smith's instructions. `true` means a Python sandbox is available (only Gemini has one). */
  instructions: (runCode: boolean) => string;
  messages: Msg[];
  geminiKind: GeminiKind;
  webSearch: boolean;
  canRunCode: boolean;
  maxTokens: number;
}

/**
 * Picks the best available free provider for the task and returns its stream. If one fails before answering,
 * the next best one is tried (at most four attempts). Returns response null when no free provider can answer,
 * so the caller can use its last-resort path. Nothing here ever calls a model outside the registry.
 */
/**
 * Models whose replies get many thumbs-down are used a little less. Needs at least 8 ratings in the last 14 days and
 * only kicks in above a 35% thumbs-down rate; the nudge is capped at 2 points so a model is never shut out by ratings.
 */
let feedbackCache: { at: number; map: Map<string, number> } | null = null;
async function feedbackPenalties(): Promise<Map<string, number>> {
  if (feedbackCache && Date.now() - feedbackCache.at < 600_000) return feedbackCache.map;
  const map = new Map<string, number>();
  try {
    const r = await sql<{ provider: string; model: string; up: number; down: number }>`
      select provider, model, count(*) filter (where rating = 1)::int as up, count(*) filter (where rating = -1)::int as down
      from reply_feedback where created_at >= now() - interval '14 days' and provider is not null group by 1, 2`.execute(db);
    for (const x of r.rows) {
      const n = x.up + x.down;
      if (n < 8) continue;
      const downRate = x.down / n;
      if (downRate > 0.35) map.set(`${x.provider}/${x.model}`, Math.min(20, Math.round((downRate - 0.35) * 50)));
    }
  } catch {
    /* ratings are optional; routing works without them */
  }
  feedbackCache = { at: Date.now(), map };
  return map;
}

export async function routeReply(o: RouteOptions): Promise<{ response: Response | null; tried: boolean }> {
  const [cfg, usage, health, ratingPenalty] = await Promise.all([loadCfg(), usageCounts(), healthCounts(), feedbackPenalties()]);
  const geminiKey = env("GEMINI_API_KEY");
  const entries: { p: ProviderDef; m: ModelDef; rank: number; broken: boolean }[] = [];
  const approx = Math.ceil((o.instructions(false).length + JSON.stringify(o.messages).length) / 3.5) + 2500;

  PROVIDERS.forEach((p, index) => {
    if (!providerReady(p) || !providerEnabled(cfg, p) || isCool(`p:${p.id}`)) return;
    if (!p.native && !baseUrl(p)) return;
    const u = usage.get(p.id);
    if (p.limits.rpd && (u?.today ?? 0) >= p.limits.rpd - 1) return;
    if (p.limits.tpm && tpmUsed(p.id) + approx > p.limits.tpm) return;
    if (p.limits.rpmonth && (u?.month ?? 0) >= p.limits.rpmonth - 5) return;
    const priority = providerPriority(cfg, p, index);
    for (const m of p.models) {
      if (!modelEnabled(cfg, p, m) || isCool(`m:${p.id}/${m.id}`)) continue;
      if (o.task === "vision" && !m.vision) continue;
      if (o.task === "documents" && !m.pdf) continue;
      if (p.id === "openrouter" && !m.id.endsWith(":free")) continue; // zero-paid-spend guard
      entries.push({ p, m, broken: isBroken(cfg, p, m), rank: (m.scores[o.task] ?? m.scores.general ?? 4) * 10 + (10 - priority) - healthPenalty(health.get(p.id), o.task) - (ratingPenalty.get(`${p.id}/${m.id}`) ?? 0) });
    }
  });
  // Models whose last health check failed are not depended on. Only if every model has failed its check is the
  // check ignored, so Smith can still try rather than give up.
  const working = entries.filter((e) => !e.broken);
  if (working.length > 0 && working.length < entries.length) entries.splice(0, entries.length, ...working);
  entries.sort((a, b) => b.rank - a.rank);

  // Balanced mode (the default): models that are nearly as good as the best one take turns, weighted by how much
  // free quota the provider has left today. Correctness comes first, so how far from the best a model may be depends
  // on the task: everyday chat and voice 2 points, coding and reasoning 1 point, and maths and science, pictures,
  // documents and anything using web search never share (the best model, with its Python checking, always answers
  // first). Fallback order, cool-downs and recovery are untouched. "smart" mode keeps the strict best-first order.
  const BALANCE_TOLERANCE: Partial<Record<Task, number>> = { general: 20, voice: 20, code: 10, reasoning: 10 };
  const tolerance = BALANCE_TOLERANCE[o.task];
  if ((cfg.get("ai.mode") ?? "balanced") !== "smart" && tolerance !== undefined && !(o.webSearch && o.task !== "voice") && entries.length > 1) {
    const top = entries[0].rank;
    const pool = entries.filter((e) => e.rank >= top - tolerance);
    const rest = entries.filter((e) => e.rank < top - tolerance);
    const perProviderInPool = new Map<string, number>();
    for (const e of pool) perProviderInPool.set(e.p.id, (perProviderInPool.get(e.p.id) ?? 0) + 1);
    const weightOf = (e: (typeof entries)[number]) => {
      const today = usage.get(e.p.id)?.today ?? 0;
      const frac = Math.min(0.95, today / (e.p.limits.rpd ?? 1000));
      return ((1 - frac) ** 2 + 0.02) / (perProviderInPool.get(e.p.id) ?? 1);
    };
    const ordered: typeof entries = [];
    const left = [...pool];
    while (left.length) {
      const weights = left.map(weightOf);
      let pick = Math.random() * weights.reduce((a, b) => a + b, 0);
      let idx = 0;
      for (; idx < left.length - 1; idx++) {
        pick -= weights[idx];
        if (pick <= 0) break;
      }
      ordered.push(left.splice(idx, 1)[0]);
    }
    entries.splice(0, entries.length, ...ordered, ...rest);
  }

  const chain: typeof entries = [];
  const perProvider = new Map<string, number>();
  for (const e of entries) {
    const n = perProvider.get(e.p.id) ?? 0;
    if (n >= (e.p.native ? 1 : 2)) continue;
    perProvider.set(e.p.id, n + 1);
    chain.push(e);
    if (chain.length >= 4) break;
  }

  let tried = false;
  let attempt = 0;
  for (const e of chain) {
    tried = true;
    if (e.p.native) {
      let n = 0;
      let lastStatus = 0;
      const usable = e.p.models.filter((m) => modelEnabled(cfg, e.p, m) && !isCool(`m:gemini/${m.id}`));
      const allowed = (usable.some((m) => !isBroken(cfg, e.p, m)) ? usable.filter((m) => !isBroken(cfg, e.p, m)) : usable).map((m) => m.id);
      const response = await startGeminiReply({
        apiKey: geminiKey,
        instructions: o.instructions(o.canRunCode),
        messages: o.messages,
        kind: o.geminiKind,
        webSearch: o.webSearch,
        userId: o.userId,
        userImages: o.userImages,
        runCode: o.canRunCode,
        maxTokens: o.maxTokens,
        allowedModels: allowed,
        onAttempt: (a) => {
          lastStatus = a.status;
          logAi({ userId: o.userId, provider: "gemini", model: a.model, task: o.task, ok: a.ok, status: a.status, ms: a.ms, fallback: attempt > 0 || n > 0 });
          n += 1;
        },
      });
      if (response) return { response, tried };
      penalize(e.p, "", lastStatus === 0 ? 503 : lastStatus);
    } else {
      const base = baseUrl(e.p)!;
      const controller = new AbortController();
      // Said again at the very end, because these models obey the last lines best: Smith's screen shows plain text, not LaTeX.
      const instructions =
        o.instructions(false) +
        "\n\nFINAL REMINDER ON FORMATTING: never use LaTeX or dollar-sign maths (no \\[ \\], \\( \\), $...$, \\frac, \\sqrt). Write maths as plain text with Unicode symbols, for example x² + 3x − 4 = 0, (a + b)/2, √(x + 1), 5 × 10³. Put each calculation step on its own line.";
      const messages = compatMessages(instructions, o.messages, e.m.vision);
      const tools = e.m.tools ? compatTools(o.webSearch) : [];
      const maxTokens = Math.min(o.maxTokens, 4096);
      // With several keys for one provider, take turns, and move to the next key when one is refused or out of quota.
      const keys = apiKeys(e.p);
      const turn = keyTurn.get(e.p.id) ?? 0;
      keyTurn.set(e.p.id, turn + 1);
      let lastFail: { failed: number; retryAfter?: number } | null = null;
      let success: { res: Response; key: string } | null = null;
      for (let j = 0; j < keys.length; j++) {
        const ki = (turn + j) % keys.length;
        if (keys.length > 1 && isCool(`k:${e.p.id}:${ki}`)) continue;
        const t0 = Date.now();
        noteTokens(e.p.id, approx);
        const opened = await openCompat(e.p, base, e.m.id, messages, tools, maxTokens, controller.signal, keys[ki]);
        const ms = Date.now() - t0;
        if ("failed" in opened) {
          logAi({ userId: o.userId, provider: e.p.id, model: e.m.id, task: o.task, ok: false, status: opened.failed || null, ms, fallback: attempt > 0 || j > 0 });
          lastFail = { failed: opened.failed, retryAfter: opened.retryAfter };
          if (keys.length > 1 && [401, 402, 403, 429].includes(opened.failed)) {
            coolFor(`k:${e.p.id}:${ki}`, opened.failed === 429 ? Math.min(600, Math.max(30, opened.retryAfter ?? 60)) * 1000 : 600_000);
            continue;
          }
          break;
        }
        logAi({ userId: o.userId, provider: e.p.id, model: e.m.id, task: o.task, ok: true, status: 200, ms, fallback: attempt > 0 || j > 0 });
        success = { res: opened.res, key: keys[ki] };
        break;
      }
      if (success) {
        const usedProvider = e.p.id;
        const recover = async (msgs: any[]): Promise<Response | null> => {
          // Any other connected, healthy, non-Gemini provider can finish the sentence.
          for (const alt of entries) {
            if (alt.p.native || alt.p.id === usedProvider || isCool(`p:${alt.p.id}`)) continue;
            const altBase = baseUrl(alt.p);
            const altKeys = apiKeys(alt.p);
            if (!altBase || !altKeys.length) continue;
            const opened = await openCompat(alt.p, altBase, alt.m.id, msgs, [], maxTokens, controller.signal, altKeys[0]);
            if ("failed" in opened) {
              penalize(alt.p, alt.m.id, opened.failed, opened.retryAfter);
              continue;
            }
            logAi({ userId: o.userId, provider: alt.p.id, model: alt.m.id, task: o.task, ok: true, status: 200, ms: null, fallback: true });
            return opened.res;
          }
          return null;
        };
        const response = compatResponse({ p: e.p, base, modelId: e.m.id, messages, tools, maxTokens, first: success.res, controller, geminiKey: o.webSearch ? geminiKey : "", searchOn: o.webSearch, key: success.key, userId: o.userId, userImages: o.userImages, recover });
        return { response, tried };
      }
      penalize(e.p, e.m.id, lastFail?.failed ?? 429, lastFail?.retryAfter);
    }
    attempt += 1;
  }
  return { response: null, tried };
}

// ---------------------------------------------------------------- admin: status and real connection tests

async function listModels(p: ProviderDef): Promise<Set<string> | null> {
  try {
    if (p.native) {
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": env("GEMINI_API_KEY") } });
      if (!res.ok) return null;
      const data: any = await res.json();
      return new Set<string>((data?.models ?? []).map((m: any) => String(m.name ?? "").replace(/^models\//, "")));
    }
    const base = baseUrl(p);
    if (!base || p.id === "cloudflare") return null;
    const res = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${env(p.envKeys[0])}` }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const data: any = await res.json();
    return new Set<string>((data?.data ?? []).map((m: any) => String(m.id ?? "")));
  } catch {
    return null;
  }
}

/** A real request with the provider's real key. Records the result so the dashboard can show it. */
export async function testProvider(id: string, modelId?: string): Promise<{ ok: boolean; ms: number; status: number | null; message: string }> {
  const p = findProvider(id);
  if (!p) return { ok: false, ms: 0, status: null, message: "Unknown provider." };
  if (!providerReady(p)) return { ok: false, ms: 0, status: null, message: "No key is connected for this provider yet." };
  const cfg = await loadCfg(true);
  const m = (modelId ? p.models.find((x) => x.id === modelId) : null) ?? p.models.find((x) => modelEnabled(cfg, p, x)) ?? p.models[0];
  const t0 = Date.now();
  let ok = false;
  let status: number | null = null;
  let message = "";

  if (p.native) {
    // Probe the candidate model ids side by side, so the dashboard shows exactly which ones answer and how fast.
    const ids = ["gemini-3.1-flash-lite", "gemini-flash-lite-latest", "gemini-flash-latest", "gemini-3-flash-preview", "gemini-pro-latest", "gemini-3.1-pro-preview", "gemini-2.5-flash"];
    const probes = await Promise.all(
      ids.map(async (mid) => {
        const t = Date.now();
        try {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${mid}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": env("GEMINI_API_KEY") },
            body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Reply with the single word OK." }] }], generationConfig: { maxOutputTokens: 64 } }),
            signal: AbortSignal.timeout(20_000),
          });
          return { mid, status: res.status, ms: Date.now() - t };
        } catch {
          return { mid, status: 0, ms: Date.now() - t };
        }
      }),
    );
    ok = probes.some((x) => x.status === 200);
    status = ok ? 200 : null;
    message = "Model probe: " + probes.map((x) => `${x.mid} ${x.status || "timeout"} (${x.ms} ms)`).join("; ");
  } else {
    const base = baseUrl(p);
    if (!base) {
      message = "The Cloudflare Account ID is missing or not valid.";
    } else {
      // Every connected key is tested on its own, so a bad second key cannot hide behind a good first one.
      const keys = apiKeys(p);
      const notes: string[] = [];
      for (let i = 0; i < keys.length; i++) {
        let note = "";
        try {
          const res = await fetch(`${base}/chat/completions`, {
            method: "POST",
            signal: AbortSignal.timeout(20_000),
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${keys[i]}`, ...(p.id === "github" ? { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" } : {}) },
            body: JSON.stringify({ model: m.id, messages: [{ role: "user", content: "Reply with the single word OK." }], max_tokens: 64 }),
          });
          const raw = await res.text().catch(() => "");
          let data: any = null;
          try { data = JSON.parse(raw); } catch { /* not JSON */ }
          const keyOk = res.ok && Array.isArray(data?.choices);
          const reply = String(data?.choices?.[0]?.message?.content ?? "").trim().slice(0, 40);
          const asText = (v: any) => (v == null ? "" : typeof v === "string" ? v : JSON.stringify(v));
          const why = (asText(data?.error?.message) || asText(data?.message) || asText(data?.detail) || asText(data?.error) || (data ? "" : raw)).slice(0, 220) || (res.ok && !keyOk ? `unexpected reply: ${raw.slice(0, 160)}` : "");
          note = keyOk ? `${m.label} answered${reply ? `: "${reply}"` : "."}` : `${p.name} answered with HTTP ${res.status}${why ? `: ${why}` : "."}`;
          if (keyOk) {
            ok = true;
            status = 200;
            uncool(`k:${p.id}:${i}`);
          } else if (status !== 200) {
            status = res.status;
          }
        } catch {
          note = `${p.name} could not be reached.`;
        }
        notes.push(keys.length > 1 ? `Key ${i + 1}: ${note}` : note);
      }
      message = notes.join(" | ");
    }
  }

  const ms = Date.now() - t0;
  const names = await listModels(p);
  if (!ok && p.native) {
    message = names
      ? `${message} The key itself works. Models Google lists for it: ${[...names].filter((n) => n.startsWith("gemini-")).slice(0, 14).join(", ")}`
      : `${message} Google's model list also refused this key.`;
  } else if (!ok && names) {
    const offered = p.id === "openrouter" ? [...names].filter((n) => n.endsWith(":free")) : [...names];
    message = `${message} The key can list models, so it is valid; model ids it offers include: ${offered.slice(0, p.id === "openrouter" ? 30 : 8).join(", ")}`;
  }
  const listed = names ? Object.fromEntries(p.models.map((x) => [x.id, names.has(x.id)])) : null;
  logAi({ userId: null, provider: p.id, model: m.id, task: "test", routing: "test", ok, status, ms, fallback: false });
  if (ok) {
    uncool(`p:${p.id}`);
    uncool(`m:${p.id}/${m.id}`);
  }
  await setAiSetting(`ai.p.${p.id}.lastTest`, JSON.stringify({ at: Date.now(), ok, ms, status, message, listed }));
  return { ok, ms, status, message };
}

/** One tiny real request to one model. A busy answer (429) counts as working: the model exists, it is just out of quota for now. */
async function pingModel(p: ProviderDef, m: ModelDef): Promise<ModelHealth> {
  const t0 = Date.now();
  const done = (ok: boolean, status: number | null, msg: string): ModelHealth => ({ at: Date.now(), ok, status, ms: Date.now() - t0, msg: msg.slice(0, 160) });
  const key = apiKeys(p)[0];
  if (!key) return done(false, null, "No key.");
  try {
    let res: Response;
    if (p.native) {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m.id}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Reply with the single word OK." }] }], generationConfig: { maxOutputTokens: 64 } }),
        signal: AbortSignal.timeout(15_000),
      });
    } else {
      const base = baseUrl(p);
      if (!base) return done(false, null, "Not set up (missing account id).");
      res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        signal: AbortSignal.timeout(15_000),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, ...(p.id === "github" ? { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" } : {}) },
        body: JSON.stringify({ model: m.id, messages: [{ role: "user", content: "Reply with the single word OK." }], max_tokens: 32 }),
      });
    }
    const raw = await res.text().catch(() => "");
    if (res.status === 429) return done(true, 429, "Busy right now (free quota), but the model exists.");
    if (!res.ok) return done(false, res.status, raw.replace(/\s+/g, " ").slice(0, 140) || `HTTP ${res.status}`);
    let data: any = null;
    try { data = JSON.parse(raw); } catch { /* not JSON */ }
    const good = p.native ? Array.isArray(data?.candidates) : Array.isArray(data?.choices);
    return done(good, res.status, good ? "Answered." : `Unexpected reply: ${raw.slice(0, 100)}`);
  } catch (err) {
    return done(false, 0, err instanceof Error && err.name === "TimeoutError" ? "Timed out." : "Could not be reached.");
  }
}

export type ModelTestRow = { provider: string; model: string; label: string; ok: boolean; status: number | null; ms: number; msg: string };

/**
 * Checks every switched-on model of every connected provider with a real request and remembers the result. Models that
 * fail are left out of routing (see isBroken) until a later check passes. `onlyBroken` rechecks just the failed ones.
 */
export async function testAllModels(opts: { onlyBroken?: boolean } = {}): Promise<ModelTestRow[]> {
  const cfg = await loadCfg(true);
  const rows: ModelTestRow[] = [];
  await Promise.all(
    PROVIDERS.map(async (p) => {
      if (!providerReady(p) || !providerEnabled(cfg, p)) return;
      if (!p.native && !baseUrl(p)) return;
      const map = modelHealthMap(cfg, p);
      let changed = false;
      for (const m of p.models) {
        if (!modelEnabled(cfg, p, m)) continue;
        if (opts.onlyBroken && !(map[m.id] && !map[m.id].ok)) continue;
        const h = await pingModel(p, m);
        map[m.id] = h;
        changed = true;
        rows.push({ provider: p.id, model: m.id, label: `${p.name}: ${m.label}`, ok: h.ok, status: h.status, ms: h.ms, msg: h.msg });
      }
      if (changed) await setAiSetting(`ai.p.${p.id}.modelHealth`, JSON.stringify(map));
    }),
  );
  return rows;
}

export type RoutingMode = "balanced" | "smart";
export async function getRoutingMode(): Promise<RoutingMode> {
  const cfg = await loadCfg(true);
  return cfg.get("ai.mode") === "smart" ? "smart" : "balanced";
}

export async function getAiStatus() {
  const [cfg, usage, health] = await Promise.all([loadCfg(true), usageCounts(true), healthCounts(true)]);
  return PROVIDERS.map((p, index) => {
    let lastTest: { at: number; ok: boolean; ms: number; status: number | null; message: string; listed: Record<string, boolean> | null } | null = null;
    try {
      lastTest = JSON.parse(cfg.get(`ai.p.${p.id}.lastTest`) ?? "null");
    } catch {
      // ignore
    }
    const u = usage.get(p.id);
    return {
      id: p.id,
      name: p.name,
      site: p.site,
      keyPage: p.keyPage,
      envKeys: p.envKeys,
      free: p.free,
      limits: p.limits,
      ready: providerReady(p),
      maskedKey: maskedKey(p),
      enabled: providerEnabled(cfg, p),
      priority: providerPriority(cfg, p, index),
      today: u?.today ?? 0,
      month: u?.month ?? 0,
      recentOk: health.get(p.id)?.ok ?? 0,
      recentFail: health.get(p.id)?.fail ?? 0,
      recentAvgMs: health.get(p.id)?.avgMs ?? 0,
      keyCount: apiKeys(p).length,
      coolingSeconds: coolLeft(`p:${p.id}`),
      lastTest,
      models: p.models.map((m) => ({
        id: m.id,
        label: m.label,
        ctx: m.ctx,
        vision: m.vision,
        pdf: m.pdf,
        tools: m.tools,
        enabled: modelEnabled(cfg, p, m),
        listed: lastTest?.listed ? (lastTest.listed[m.id] ?? null) : null,
        coolingSeconds: coolLeft(`m:${p.id}/${m.id}`),
        health: modelHealthMap(cfg, p)[m.id] ?? null,
        broken: isBroken(cfg, p, m),
      })),
    };
  });
}

