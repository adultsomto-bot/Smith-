import { z } from "zod";
import superjson from "superjson";

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("list") }),
  z.object({ op: z.literal("fired"), id: z.number().int() }),
  z.object({ op: z.literal("cancel"), id: z.number().int() }),
]);

export type ReminderItem = { id: number; text: string; dueAt: string };

async function call<T>(body: z.input<typeof schema>): Promise<T> {
  const res = await fetch("/_api/reminders", { method: "POST", body: superjson.stringify(schema.parse(body)), headers: { "Content-Type": "application/json" }, credentials: "include" });
  const text = await res.text();
  if (!res.ok) throw new Error("Couldn't reach your reminders.");
  return superjson.parse<T>(text);
}

export const listReminders = () => call<{ reminders: ReminderItem[] }>({ op: "list" });
export const markReminderFired = (id: number) => call<{ ok: true }>({ op: "fired", id });
export const cancelReminderRequest = (id: number) => call<{ ok: true }>({ op: "cancel", id });
