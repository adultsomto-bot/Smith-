import { db } from "./db";

/**
 * Controls the owner changes from the admin dashboard. Smith reads them, so
 * the two apps stay in sync through the same database.
 * Server-side only (it imports the database helper).
 */
export interface AppSettingsValues {
  /** Smith shows a "back soon" screen to everyone except admins. */
  maintenanceMode: boolean;
  maintenanceMessage: string;
  /** A banner shown at the top of Smith. Empty text hides it. */
  announcement: string;
  announcementTone: "info" | "success" | "warning";
  /** An optional button on the banner. */
  announcementLink: string;
  announcementLinkLabel: string;
  /** The banner hides itself at this time (milliseconds). 0 means it stays until removed. */
  announcementExpiresAt: number;
  /** When false the Create account tab is closed. */
  signupsOpen: boolean;
  /** Messages one person can send per day (0 means no limit). */
  dailyMessageLimit: number;
  webSearchEnabled: boolean;
  deepModeEnabled: boolean;
  codeModeEnabled: boolean;
  /** Study mode (the PDF quiz game) is open to everyone. */
  studyModeEnabled: boolean;
  /** The Study mode promo banner is shown at the top of Smith. */
  studyBannerEnabled: boolean;
  /** Study sets one person can make per day (admins are never limited). */
  studyDailyLimit: number;
  /** How many of the newest messages in a chat Smith reads each time it answers. */
  chatHistoryLimit: number;
  /** Extra instructions the owner adds to Smith's brain for everyone. */
  systemAddendum: string;
}

export const DEFAULT_SETTINGS: AppSettingsValues = {
  maintenanceMode: false,
  maintenanceMessage: "Smith is getting an upgrade. Please check back in a few minutes.",
  announcement: "",
  announcementTone: "info",
  announcementLink: "",
  announcementLinkLabel: "",
  announcementExpiresAt: 0,
  signupsOpen: true,
  dailyMessageLimit: 0,
  webSearchEnabled: true,
  deepModeEnabled: true,
  codeModeEnabled: true,
  studyModeEnabled: true,
  studyBannerEnabled: true,
  studyDailyLimit: 8,
  chatHistoryLimit: 40,
  systemAddendum: "",
};

const TONES = ["info", "success", "warning"] as const;

function coerce(raw: Record<string, string>): AppSettingsValues {
  const d = DEFAULT_SETTINGS;
  const bool = (k: keyof AppSettingsValues, fallback: boolean) =>
    raw[k] === undefined ? fallback : raw[k] === "true";
  const text = (k: keyof AppSettingsValues, fallback: string, max: number) =>
    raw[k] === undefined ? fallback : String(raw[k]).slice(0, max);
  const limit = Number(raw.dailyMessageLimit ?? d.dailyMessageLimit);
  const tone = raw.announcementTone as (typeof TONES)[number];
  return {
    maintenanceMode: bool("maintenanceMode", d.maintenanceMode),
    maintenanceMessage: text("maintenanceMessage", d.maintenanceMessage, 300),
    announcement: text("announcement", d.announcement, 400),
    announcementTone: TONES.includes(tone) ? tone : d.announcementTone,
    announcementLink: text("announcementLink", d.announcementLink, 300),
    announcementLinkLabel: text("announcementLinkLabel", d.announcementLinkLabel, 30),
    announcementExpiresAt: Number.isFinite(Number(raw.announcementExpiresAt)) ? Math.max(0, Math.floor(Number(raw.announcementExpiresAt))) : 0,
    signupsOpen: bool("signupsOpen", d.signupsOpen),
    dailyMessageLimit: Number.isFinite(limit) ? Math.max(0, Math.min(10000, Math.floor(limit))) : 0,
    webSearchEnabled: bool("webSearchEnabled", d.webSearchEnabled),
    deepModeEnabled: bool("deepModeEnabled", d.deepModeEnabled),
    codeModeEnabled: bool("codeModeEnabled", d.codeModeEnabled),
    studyModeEnabled: bool("studyModeEnabled", d.studyModeEnabled),
    studyBannerEnabled: bool("studyBannerEnabled", d.studyBannerEnabled),
    studyDailyLimit: Number.isFinite(Number(raw.studyDailyLimit)) && raw.studyDailyLimit !== undefined ? Math.max(1, Math.min(50, Math.floor(Number(raw.studyDailyLimit)))) : d.studyDailyLimit,
    chatHistoryLimit: Number.isFinite(Number(raw.chatHistoryLimit)) && raw.chatHistoryLimit !== undefined ? Math.max(4, Math.min(80, Math.floor(Number(raw.chatHistoryLimit)))) : d.chatHistoryLimit,
    systemAddendum: text("systemAddendum", d.systemAddendum, 2000),
  };
}

// A short in-memory cache keeps this to about one tiny query per few seconds per
// server instance instead of one per chat message.
const CACHE_MS = 8_000;
let cache: { at: number; value: AppSettingsValues } | null = null;

export async function getAppSettings(opts: { fresh?: boolean } = {}): Promise<AppSettingsValues> {
  const now = Date.now();
  if (!opts.fresh && cache && now - cache.at < CACHE_MS) return cache.value;
  try {
    const rows = await db.selectFrom("appSettings").select(["key", "value"]).execute();
    const raw: Record<string, string> = {};
    for (const r of rows) raw[r.key] = r.value;
    const value = coerce(raw);
    cache = { at: now, value };
    return value;
  } catch (err) {
    console.error("settings read failed", err);
    // Never block Smith because settings could not be read.
    return cache?.value ?? DEFAULT_SETTINGS;
  }
}

export async function saveAppSettings(patch: Partial<AppSettingsValues>): Promise<AppSettingsValues> {
  const entries = Object.entries(patch).filter(([, v]) => v !== undefined) as [string, unknown][];
  if (entries.length > 0) {
    const now = new Date();
    await db
      .insertInto("appSettings")
      .values(entries.map(([key, v]) => ({ key, value: String(v), updatedAt: now })))
      .onConflict((oc) =>
        oc.column("key").doUpdateSet((eb) => ({
          value: eb.ref("excluded.value"),
          updatedAt: now,
        }))
      )
      .execute();
  }
  cache = null;
  return getAppSettings({ fresh: true });
}

/** What Smith is allowed to know (no admin-only fields). */
export function publicSettings(s: AppSettingsValues) {
  return {
    maintenanceMode: s.maintenanceMode,
    maintenanceMessage: s.maintenanceMessage,
    // An announcement past its end time is simply not sent to anyone.
    announcement: s.announcementExpiresAt > 0 && Date.now() > s.announcementExpiresAt ? "" : s.announcement,
    announcementTone: s.announcementTone,
    // Only web addresses or in-app paths can be linked, never scripts.
    announcementLink: /^(https?:\/\/|\/)/i.test(s.announcementLink) ? s.announcementLink : "",
    announcementLinkLabel: s.announcementLinkLabel,
    signupsOpen: s.signupsOpen,
    dailyMessageLimit: s.dailyMessageLimit,
    chatHistoryLimit: s.chatHistoryLimit,
    webSearchEnabled: s.webSearchEnabled,
    deepModeEnabled: s.deepModeEnabled,
    codeModeEnabled: s.codeModeEnabled,
    studyModeEnabled: s.studyModeEnabled,
    studyBannerEnabled: s.studyBannerEnabled && s.studyModeEnabled,
  };
}

export type PublicSettings = ReturnType<typeof publicSettings>;
