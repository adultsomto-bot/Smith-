import { z } from "zod";
import superjson from "superjson";

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("live") }),
  z.object({ op: z.literal("insights") }),
  z.object({ op: z.literal("security") }),
  z.object({ op: z.literal("audit"), limit: z.number().int().min(10).max(300).default(100) }),
  z.object({ op: z.literal("auditCsv") }),
  z.object({ op: z.literal("pulse") }),
  z.object({ op: z.literal("limits") }),
  z.object({ op: z.literal("week") }),
  z.object({ op: z.literal("usage") }),
  z.object({ op: z.literal("imageGen"), enabled: z.boolean().optional(), cap: z.number().int().min(0).max(500).optional() }),
]);

export interface LiveInfo {
  at: string;
  activeNow: number;
  active1h: number;
  active24h: number;
  messages1h: number;
  messages24h: number;
  signups24h: number;
  signups7d: number;
  totalUsers: number;
  errors1h: number;
  aiCalls1h: number;
  aiAvgMs1h: number;
  dbMb: number;
  dbLimitMb: number;
  tables: { name: string; rows: number; mb: number }[];
  hourly: { hour: string; messages: number; users: number }[];
  voice: { groqToday: number; groqLimit: number; cloudflareNeuronsToday: number; cloudflareLimit: number; usersToday: number };
  cache: { entries: number; hits: number };
  lastBackupAt: string | null;
  inboxNew: number;
  searchProblem: { at: string; text: string } | null;
  suspended: number;
  problems: { at: string; provider: string; model: string; kind: string | null; status: number | null }[];
}

export interface InsightsInfo {
  topUsers: { id: number; email: string; name: string; messages: number; days: number }[];
  inactive14d: number;
  neverMessaged: number;
  retention: { cohort: number; day1: number; day7: number; eligible7: number };
  heavyDay: { hour: number; messages: number }[];
  modes: { mode: string; count: number }[];
  quickActions: { action: string; count: number }[];
}

export interface SecurityEvents {
  failed24h: number;
  lockedNow: string[];
  topFailed: { email: string; count: number; lastAt: string }[];
  newDevices: { email: string; userAgent: string | null; firstSeenAt: string }[];
  suspended: { id: number; email: string; since: string }[];
  admins: { id: number; email: string; lastLoginAt: string | null }[];
  totpAdmins: number;
}

export interface AuditRow {
  id: number;
  at: string;
  admin: string;
  action: string;
  target: string | null;
  detail: string | null;
}

export interface ImageGenInfo {
  enabled: boolean;
  cap: number;
  usedToday: number;
  peopleToday: number;
  week: number;
  perUser: number;
  configured: boolean;
}

export type WeekNumber = { now: number; before: number };
export type WeekInfo = {
  newUsers: WeekNumber;
  activeUsers: WeekNumber;
  messages: WeekNumber;
  studySets: WeekNumber;
  thumbsUp: number;
  thumbsDown: number;
  aiCalls: number;
  aiFailures: number;
  worstProvider: { provider: string; failRate: number; calls: number } | null;
};

export type MonitorInput = z.input<typeof schema>;

async function call<T>(body: MonitorInput): Promise<T> {
  const res = await fetch("/_api/admin/monitor", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = superjson.parse(text);
  } catch {
    // not JSON
  }
  if (!res.ok) throw new Error(parsed?.message || `The server did not answer properly (code ${res.status}).`);
  return parsed as T;
}

export const getLive = () => call<LiveInfo>({ op: "live" });
export const getInsights = () => call<InsightsInfo>({ op: "insights" });
export const getSecurityEvents = () => call<SecurityEvents>({ op: "security" });
export interface PulseInfo {
  dbMs: number;
  reminders: { pending: number; overdue: number };
  voiceReplyMs: number;
  study: { setsToday: number; activePlayers: number; remindersOn: number };
  slowestProvider: { name: string; ms: number } | null;
  providers: { name: string; ok: number; fail: number; ms: number }[];
  secrets: { name: string; set: boolean }[];
}
export interface LimitsInfo {
  resetsInMinutes: number;
  rows: { provider: string; used: number; guide: number | null; failed: number }[];
  images: { used: number; cap: number; neuronsGuess: number };
}
export const getLimits = () => call<LimitsInfo>({ op: "limits" });
export const getUsage = () => call<{ feature: string; people: number; days: number }[]>({ op: "usage" });
export const getWeek = () => call<WeekInfo>({ op: "week" });
export const getPulse = () => call<PulseInfo>({ op: "pulse" });
export const getImageGen = () => call<ImageGenInfo>({ op: "imageGen" });
export const setImageGen = (patch: { enabled?: boolean; cap?: number }) => call<ImageGenInfo>({ op: "imageGen", ...patch });
export const getAudit = (limit = 100) => call<AuditRow[]>({ op: "audit", limit });

export async function downloadAuditCsv(): Promise<void> {
  const res = await fetch("/_api/admin/monitor", { method: "POST", body: superjson.stringify({ op: "auditCsv" }), headers: { "Content-Type": "application/json" }, credentials: "include" });
  if (!res.ok) throw new Error("Could not download the log.");
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `smith-audit-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
