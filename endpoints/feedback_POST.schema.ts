import { z } from "zod";
import superjson from "superjson";

export const FEEDBACK_REASONS = ["wrong", "unhelpful", "too_long", "too_short", "other"] as const;

export const schema = z.object({
  rating: z.union([z.literal(1), z.literal(-1)]),
  reason: z.enum(FEEDBACK_REASONS).optional(),
  mode: z.enum(["fast", "deep", "code"]).optional(),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { ok: true };

/** Sends a thumbs up or down for one reply. Only the rating and reason are kept, never the message text. */
export const postFeedback = async (body: InputType, init?: RequestInit): Promise<OutputType> => {
  const validated = schema.parse(body);
  const result = await fetch(`/_api/feedback`, {
    method: "POST",
    body: superjson.stringify(validated),
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    credentials: "include",
  });
  if (!result.ok) {
    let message = "Couldn't send your feedback.";
    try {
      message = superjson.parse<{ message?: string }>(await result.text()).message ?? message;
    } catch {
      // keep the default message
    }
    throw new Error(message);
  }
  return superjson.parse<OutputType>(await result.text());
};
