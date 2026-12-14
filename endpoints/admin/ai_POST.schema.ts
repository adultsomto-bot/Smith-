import { z } from "zod";
import superjson from "superjson";

const provider = z.string().min(1).max(40);

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("status") }),
  z.object({ op: z.literal("toggleProvider"), provider, enabled: z.boolean() }),
  z.object({ op: z.literal("toggleModel"), provider, model: z.string().min(1).max(120), enabled: z.boolean() }),
  z.object({ op: z.literal("setPriority"), provider, priority: z.number().int().min(1).max(9) }),
  z.object({ op: z.literal("test"), provider, model: z.string().max(120).optional() }),
  z.object({ op: z.literal("getMode") }),
  z.object({ op: z.literal("testAll") }),
  z.object({ op: z.literal("setMode"), mode: z.enum(["balanced", "smart"]) }),
  z.object({
    op: z.literal("analytics"),
    days: z.number().int().min(1).max(90).default(7),
    provider: provider.optional(),
    model: z.string().max(120).optional(),
    task: z.string().max(20).optional(),
  }),
]);

export type AiInput = z.input<typeof schema>;

export interface AiModelStatus {
  id: string;
  label: string;
  ctx: number;
  vision: boolean;
  pdf: boolean;
  tools: boolean;
  enabled: boolean;
  /** true or false after a real test checked the provider's own model list; null if not checked yet. */
  listed: boolean | null;
  coolingSeconds: number;
  /** Result of the latest real test of this one model. */
  health: { at: number; ok: boolean; status: number | null; ms: number; msg: string } | null;
  /** True while Smith is leaving this model out because its last test failed. */
  broken: boolean;
}

export interface AiProviderStatus {
  id: string;
  name: string;
  site: string;
  keyPage: string;
  envKeys: string[];
  free: string;
  limits: { rpm?: number; rpd?: number; rpmonth?: number };
  ready: boolean;
  maskedKey: string | null;
  enabled: boolean;
  priority: number;
  today: number;
  month: number;
  recentOk: number;
  recentFail: number;
  recentAvgMs: number;
  keyCount: number;
  coolingSeconds: number;
  lastTest: { at: number; ok: boolean; ms: number; status: number | null; message: string; listed: Record<string, boolean> | null } | null;
  models: AiModelStatus[];
}

export interface AiAnalytics {
  totals: { calls: number; ok: number; failed: number; rateLimited: number; fallbacks: number; avgMs: number };
  periods: { today: number; d7: number; d30: number };
  byProvider: { provider: string; calls: number; ok: number; avgMs: number }[];
  byModel: { provider: string; model: string; calls: number; ok: number; avgMs: number }[];
  byTask: { task: string; calls: number }[];
  daily: { day: string; calls: number; failed: number }[];
}

async function call<T>(body: AiInput): Promise<T> {
  const validated = schema.parse(body);
  const result = await fetch(`/_api/admin/ai`, {
    method: "POST",
    body: superjson.stringify(validated),
    headers: { "Content-Type": "application/json" },
    credentials: "include",
  });
  const text = await result.text();
  if (!result.ok) {
    let message = "Something went wrong";
    try {
      message = superjson.parse<{ message?: string }>(text).message ?? message;
    } catch {
      message = `The server did not answer properly (code ${result.status}). It may be busy; try again in a moment.`;
    }
    throw new Error(message);
  }
  return superjson.parse<T>(text);
}

export const adminAiStatus = () => call<AiProviderStatus[]>({ op: "status" });
export const adminAiAction = (body: Exclude<AiInput, { op: "status" | "test" | "analytics" | "getMode" | "testAll" }>) => call<{ ok: true }>(body);
export const adminAiMode = () => call<{ mode: "balanced" | "smart" }>({ op: "getMode" });
export const adminAiTestAll = () => call<{ rows: { provider: string; model: string; label: string; ok: boolean; status: number | null; ms: number; msg: string }[] }>({ op: "testAll" });
export const adminAiTest = (provider: string, model?: string) =>
  call<{ ok: boolean; ms: number; status: number | null; message: string }>({ op: "test", provider, model });
export const adminAiAnalytics = (q: { days: number; provider?: string; model?: string; task?: string }) =>
  call<AiAnalytics>({ op: "analytics", ...q });
