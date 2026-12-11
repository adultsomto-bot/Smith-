import { sql } from "kysely";
import { db } from "./db";

/** Server-side helpers that record how Smith is used (counts only, never message text). */

export const SAFE_DEVICE_ID = /^[A-Za-z0-9_-]{8,64}$/;

export function cleanDeviceId(value: unknown): string | null {
  return typeof value === "string" && SAFE_DEVICE_ID.test(value) ? value : null;
}

/** Start of the current day in UTC. */
export function startOfDayUtc(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export async function countMessagesToday(userId: number): Promise<number> {
  const row = await db
    .selectFrom("appEvents")
    .select(db.fn.countAll<number>().as("n"))
    .where("userId", "=", userId)
    .where("kind", "=", "message")
    .where("createdAt", ">=", startOfDayUtc())
    .executeTakeFirst();
  return Number(row?.n ?? 0);
}

/**
 * A personal daily limit the owner set for one person (null means "use the normal limit", 0 means no limit).
 * Never throws: if the lookup fails, everyone simply falls back to the normal limit.
 */
export async function getDailyLimitOverride(userId: number): Promise<number | null> {
  try {
    const { ensureSchema } = await import("./ensureSchema");
    await ensureSchema();
    const r = await sql<{ v: number | null }>`select daily_limit_override as v from users where id = ${userId}`.execute(db);
    const v = r.rows[0]?.v;
    return typeof v === "number" ? v : null;
  } catch {
    return null;
  }
}

export const QUICK_ACTIONS = ["shorter", "simpler", "detailed", "translate", "continue", "voice"] as const;
export type QuickAction = (typeof QUICK_ACTIONS)[number];

/** How a message was used, as counts only (never the text): photos attached, web search on, one-tap action. */
export type MessageExtras = { images: number; searched: boolean; action: QuickAction | null };

export async function logMessage(
  userId: number,
  mode: string,
  deviceId: string | null,
  extras: MessageExtras = { images: 0, searched: false, action: null },
) {
  try {
    const now = new Date();
    await db
      .insertInto("appEvents")
      .values({
        kind: "message",
        userId,
        mode,
        deviceId,
        createdAt: now,
        images: Math.max(0, Math.min(32000, extras.images)),
        searched: extras.searched,
        action: extras.action,
      })
      .execute();
    await db
      .updateTable("users")
      .set({ messageCount: sql<number>`message_count + 1`, lastSeenAt: now })
      .where("id", "=", userId)
      .execute();
  } catch (err) {
    console.error("message log failed", err);
  }
}

export async function logAccountEvent(kind: "signup" | "login", userId: number) {
  try {
    const now = new Date();
    await db.insertInto("appEvents").values({ kind, userId, createdAt: now }).execute();
    if (kind === "login") {
      await db.updateTable("users").set({ lastLoginAt: now, lastSeenAt: now }).where("id", "=", userId).execute();
    }
  } catch (err) {
    console.error("account event log failed", err);
  }
}
