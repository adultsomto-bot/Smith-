import { z } from "zod";
import superjson from "superjson";

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("stats") }),
  /** Sends the next batches of a notification that is still going out. */
  z.object({ op: z.literal("continue") }),
  /** Sends a test notification to this admin's own devices only, and reports what the push service answered. */
  z.object({ op: z.literal("test") }),
  z.object({
    op: z.literal("broadcast"),
    title: z.string().trim().min(1, "Add a title").max(60, "Keep the title under 60 characters"),
    body: z.string().trim().min(1, "Add a message").max(180, "Keep the message under 180 characters"),
  }),
]);

export type InputType = z.infer<typeof schema>;

export interface PushStats {
  phones: number;
  installed: number;
  browser: number;
  recent: { day: string; slot: number; sent: number; failed: number; removed: number }[];
}

export interface BroadcastResult {
  sent: number;
  failed: number;
  removed: number;
  /** True while more phones are still waiting for the notification. */
  pending: boolean;
  /** How many phones the notification is going to in total. */
  total: number;
}

export interface TestResult {
  devices: number;
  delivered: number;
  /** One line per device, written in plain words. */
  lines: string[];
}

async function call<T>(body: InputType): Promise<T> {
  const result = await fetch(`/_api/admin/push`, {
    method: "POST",
    body: superjson.stringify(schema.parse(body)),
    headers: { "Content-Type": "application/json" },
    credentials: "include",
  });
  if (!result.ok) {
    let message = "That didn't work. Please try again.";
    try {
      message = superjson.parse<{ message?: string }>(await result.text()).message ?? message;
    } catch {
      message = `The server did not answer properly (code ${result.status}). It may be busy; try again in a moment.`;
    }
    throw new Error(message);
  }
  return superjson.parse<T>(await result.text());
}

/** How many phones get notifications, how many installed Smith, and the latest sends. */
export const adminPushStats = () => call<PushStats>({ op: "stats" });

/** Sends one custom notification to every phone that turned notifications on. */
export const adminBroadcast = (title: string, body: string) => call<BroadcastResult>({ op: "broadcast", title, body });


/** Carries on sending a notification that did not fit in one go. */
export const adminContinue = () => call<BroadcastResult>({ op: "continue" });

/** Sends a test to the admin's own devices only. */
export const adminTestPush = () => call<TestResult>({ op: "test" });

/** Sends one notification to everyone and keeps going until every phone has it. Returns how many were reached. */
export async function adminBroadcastAll(title: string, body: string, onProgress?: (sent: number, total: number) => void) {
  let r = await adminBroadcast(title, body);
  let sent = r.sent;
  let failed = r.failed;
  onProgress?.(sent, r.total);
  for (let i = 0; r.pending && i < 200; i++) {
    r = await adminContinue();
    sent += r.sent;
    failed += r.failed;
    onProgress?.(sent, r.total);
  }
  return { sent, failed, total: r.total };
}
