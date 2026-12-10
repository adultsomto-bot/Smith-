import { z } from "zod";
import superjson from "superjson";

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("stats") }),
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
      // keep the default message
    }
    throw new Error(message);
  }
  return superjson.parse<T>(await result.text());
}

/** How many phones get notifications, how many installed Smith, and the latest sends. */
export const adminPushStats = () => call<PushStats>({ op: "stats" });

/** Sends one custom notification to every phone that turned notifications on. */
export const adminBroadcast = (title: string, body: string) => call<BroadcastResult>({ op: "broadcast", title, body });

