import { z } from "zod";
import superjson from "superjson";

export const schema = z.discriminatedUnion("op", [z.object({ op: z.literal("status") }), z.object({ op: z.literal("disconnect") })]);
export type GoogleStatus = { configured: boolean; connected: boolean; email: string; calendar: boolean; gmail: boolean };

async function call<T>(body: z.input<typeof schema>): Promise<T> {
  const res = await fetch("/_api/google", { method: "POST", body: superjson.stringify(schema.parse(body)), headers: { "Content-Type": "application/json" }, credentials: "include" });
  if (!res.ok) throw new Error("Couldn't reach Google settings.");
  return superjson.parse<T>(await res.text());
}
export const getGoogleStatus = () => call<GoogleStatus>({ op: "status" });
export const disconnectGoogleRequest = () => call<GoogleStatus>({ op: "disconnect" });
