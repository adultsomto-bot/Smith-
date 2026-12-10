import { z } from "zod";
import superjson from "superjson";

export const schema = z.discriminatedUnion("op", [
  /** Saves this phone's push subscription (the object subscribeToPush() returns). */
  z.object({ op: z.literal("save"), subscription: z.record(z.string(), z.unknown()) }),
  /** Tells the server whether this device opens Smith as an installed app or in the browser. */
  z.object({ op: z.literal("mode"), identity: z.string().min(8).max(2000), mode: z.enum(["standalone", "browser"]) }),
  /** Forgets one subscription, by its identity (web endpoint or native token). */
  z.object({ op: z.literal("remove"), identity: z.string().min(8).max(2000) }),
]);

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

/** Saves or removes this device's morning-notification subscription. */
export const postPush = async (body: InputType, init?: RequestInit): Promise<OutputType> => {
  const validated = schema.parse(body);
  const result = await fetch(`/_api/push`, {
    method: "POST",
    body: superjson.stringify(validated),
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    credentials: "include",
  });
  if (!result.ok) {
    let message = "Couldn't update notifications.";
    try {
      message = superjson.parse<{ message?: string }>(await result.text()).message ?? message;
    } catch {
      // keep the default message
    }
    throw new Error(message);
  }
  return superjson.parse<OutputType>(await result.text());
};
