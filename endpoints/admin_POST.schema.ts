import { z } from "zod";
import superjson from "superjson";
import type { AppSettingsValues } from "../helpers/appSettings";

const tz = z.number().int().min(-840).max(840).default(0);

export const settingsPatchSchema = z
  .object({
    maintenanceMode: z.boolean(),
    maintenanceMessage: z.string().max(300),
    announcement: z.string().max(400),
    announcementTone: z.enum(["info", "success", "warning"]),
    announcementLink: z.string().max(300),
    announcementLinkLabel: z.string().max(30),
    /** When the banner disappears by itself, as a time in milliseconds. 0 keeps it until removed. */
    announcementExpiresAt: z.number().int().min(0),
    signupsOpen: z.boolean(),
    dailyMessageLimit: z.number().int().min(0).max(10000),
    webSearchEnabled: z.boolean(),
    deepModeEnabled: z.boolean(),
    codeModeEnabled: z.boolean(),
    studyModeEnabled: z.boolean(),
    studyBannerEnabled: z.boolean(),
    studyDailyLimit: z.number().int().min(1).max(50),
    chatHistoryLimit: z.number().int().min(4).max(80),
    systemAddendum: z.string().max(2000),
  })
  .partial();

export const USER_FILTERS = ["all", "admin", "suspended", "new"] as const;
export const USER_SORTS = ["newest", "active", "messages", "today", "name"] as const;
export const USER_ACTIONS = ["suspend", "unsuspend", "delete", "make_admin", "remove_admin", "set_password", "set_limit"] as const;

export const INBOX_FILTERS = ["all", "new", "resolved"] as const;
export const INBOX_ACTIONS = ["read", "reply", "resolve", "reopen", "delete"] as const;

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("stats"), tzOffsetMinutes: tz }),
  z.object({
    op: z.literal("activity"),
    tzOffsetMinutes: tz,
    dayOffset: z.number().int().min(-90).max(0),
  }),
  z.object({
    op: z.literal("users"),
    search: z.string().max(100).default(""),
    filter: z.enum(USER_FILTERS).default("all"),
    sort: z.enum(USER_SORTS).default("newest"),
    page: z.number().int().min(1).max(10000).default(1),
  }),
  z.object({
    op: z.literal("userAction"),
    userId: z.number().int(),
    action: z.enum(USER_ACTIONS),
    password: z.string().min(8, "Use at least 8 characters").max(128).optional(),
    /** For set_limit: a number of messages a day (0 = no limit), or null to use the normal limit. */
    limit: z.number().int().min(0).max(10000).nullable().optional(),
  }),
  z.object({ op: z.literal("settings"), patch: settingsPatchSchema.optional() }),
  z.object({ op: z.literal("feedback"), tzOffsetMinutes: tz }),
  z.object({
    op: z.literal("inbox"),
    filter: z.enum(INBOX_FILTERS).default("all"),
    page: z.number().int().min(1).max(10000).default(1),
  }),
  z.object({
    op: z.literal("inboxAction"),
    id: z.number().int(),
    action: z.enum(INBOX_ACTIONS),
    reply: z.string().trim().min(2, "Write a reply first.").max(2000, "Keep the reply under 2000 characters.").optional(),
  }),
  z.object({ op: z.literal("exportUsers") }),
]);

export type AdminInput = z.input<typeof schema>;
export type UserFilter = (typeof USER_FILTERS)[number];
export type UserSort = (typeof USER_SORTS)[number];
export type UserAction = (typeof USER_ACTIONS)[number];

export interface AdminDay {
  day: string; // YYYY-MM-DD in the admin's own time zone
  opens: number;
  visitors: number;
  signups: number;
  messages: number;
  active: number;
}

export interface AdminStats {
  totals: {
    users: number;
    admins: number;
    suspended: number;
    newToday: number;
    new7: number;
    new30: number;
    opens: number;
    opensToday: number;
    visitors: number;
    visitorsToday: number;
    messages: number;
    messagesToday: number;
    messages7: number;
    dau: number;
    wau: number;
    mau: number;
    loginsToday: number;
  };
  daily: AdminDay[];
  hours: number[]; // 24 values, opens per local hour over the last 30 days
  modes: { mode: string; count: number }[];
  topUsers: { id: number; name: string; email: string; messages: number; lastSeenAt: Date | null }[];
  recentVisits: { at: Date; userId: number | null; name: string | null; email: string | null }[];
  recentSignups: { id: number; name: string; email: string; createdAt: Date }[];
  /** How Smith's features were used over the last 30 days, plus counts for the tab badges. */
  features: {
    messages30: number;
    imageMessages30: number;
    searchMessages30: number;
    actions30: { action: string; count: number }[];
    up30: number;
    down30: number;
  };
  inboxNew: number;
  generatedAt: Date;
}

export interface AdminFeedback {
  up: number;
  down: number;
  satisfaction: number | null; // percent of thumbs that were up, or null with no feedback yet
  byReason: { reason: string; count: number }[];
  byMode: { mode: string; up: number; down: number }[];
  /** Thumbs by the model that wrote the reply (from the moment this was added). */
  byModel: { provider: string; model: string; up: number; down: number }[];
  daily: { day: string; up: number; down: number }[]; // last 14 days
  recent: { at: Date; rating: 1 | -1; reason: string | null; mode: string | null; name: string | null; email: string | null }[];
}

export interface AdminInboxItem {
  id: number;
  userId: number;
  name: string;
  email: string;
  category: string;
  body: string;
  status: string;
  createdAt: Date;
  adminReply: string | null;
  repliedAt: Date | null;
}

export interface AdminInboxResult {
  items: AdminInboxItem[];
  total: number;
  page: number;
  pageSize: number;
  counts: { all: number; new: number; resolved: number };
}

export interface AdminActivity {
  dayStart: Date;
  activeUsers: number;
  guestVisits: number;
  guestTimes: Date[];
  totalVisits: number;
  totalMessages: number;
  rows: {
    userId: number;
    name: string;
    email: string;
    visits: Date[];
    messages: number;
    lastAt: Date;
  }[];
}

export interface AdminUserRow {
  id: number;
  email: string;
  displayName: string;
  role: "admin" | "user";
  createdAt: Date | null;
  lastSeenAt: Date | null;
  lastLoginAt: Date | null;
  suspendedAt: Date | null;
  openCount: number;
  messageCount: number;
  messagesToday: number;
  messages7: number;
  /** The owner's personal daily limit for this person; null means the normal limit applies. */
  dailyLimit: number | null;
}

export interface AdminUsersResult {
  users: AdminUserRow[];
  total: number;
  page: number;
  pageSize: number;
}

export type AdminSettings = AppSettingsValues;

async function call<T>(body: AdminInput, init?: RequestInit): Promise<T> {
  const validated = schema.parse(body);
  const result = await fetch(`/_api/admin`, {
    method: "POST",
    body: superjson.stringify(validated),
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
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
    throw Object.assign(new Error(message), { status: result.status });
  }
  return superjson.parse<T>(text);
}

export const adminStats = (tzOffsetMinutes: number) => call<AdminStats>({ op: "stats", tzOffsetMinutes });
export const adminActivity = (tzOffsetMinutes: number, dayOffset: number) =>
  call<AdminActivity>({ op: "activity", tzOffsetMinutes, dayOffset });
export const adminUsers = (q: { search?: string; filter?: UserFilter; sort?: UserSort; page?: number }) =>
  call<AdminUsersResult>({ op: "users", ...q });
export const adminUserAction = (userId: number, action: UserAction, password?: string, limit?: number | null) =>
  call<{ ok: true }>({ op: "userAction", userId, action, password, limit });
export const adminSettings = (patch?: Partial<AdminSettings>) => call<AdminSettings>({ op: "settings", patch });
export const adminFeedback = (tzOffsetMinutes: number) => call<AdminFeedback>({ op: "feedback", tzOffsetMinutes });
export const adminInbox = (q: { filter?: (typeof INBOX_FILTERS)[number]; page?: number }) =>
  call<AdminInboxResult>({ op: "inbox", ...q });
export const adminInboxAction = (id: number, action: (typeof INBOX_ACTIONS)[number], reply?: string) =>
  call<{ ok: true }>({ op: "inboxAction", id, action, reply });
export const adminExportUsers = () => call<{ csv: string; count: number }>({ op: "exportUsers" });

