import { z } from "zod";
import superjson from "superjson";
import type { PublicSettings } from "../../helpers/appSettings";

export const schema = z.object({
  deviceId: z.string().max(80).optional(),
});

export type OutputType = {
  settings: PublicSettings;
  /** Replies from the developer the signed-in person has not read yet. */
  unreadReplies: number;
  /** Messages the signed-in person has sent today (UTC), used for the "messages left" counter. */
  messagesToday: number;
};

/** Called when Smith (or its sign-in screen) opens: records the visit and returns the owner's live settings. */
export const postAppOpen = async (
  body: z.infer<typeof schema>,
  init?: RequestInit
): Promise<OutputType> => {
  const validated = schema.parse(body);
  const result = await fetch(`/_api/app/open`, {
    method: "POST",
    body: superjson.stringify(validated),
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    credentials: "include",
  });
  if (!result.ok) throw new Error("Could not load Smith's settings");
  return superjson.parse<OutputType>(await result.text());
};
