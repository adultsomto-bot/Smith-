import { z } from "zod";
import superjson from "superjson";
import type { LiveState } from "../helpers/liveRooms";

const question = z.object({
  q: z.string().min(3).max(1200),
  options: z.array(z.string().min(1).max(400)).length(4),
  answer: z.number().int().min(0).max(3),
  explanation: z.string().max(3000),
  topic: z.string().max(80),
});
const code = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{5}$/, "Room codes are 5 letters or numbers.");

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("create"), title: z.string().min(1).max(120), qsec: z.number().int(), questions: z.array(question).min(3).max(20) }),
  z.object({ op: z.literal("join"), code }),
  z.object({ op: z.literal("start"), code }),
  z.object({ op: z.literal("state"), code }),
  z.object({ op: z.literal("answer"), code, idx: z.number().int().min(0).max(19), choice: z.number().int().min(0).max(3) }),
]);
export type { LiveState };

export const postLive = async <T,>(body: z.input<typeof schema>): Promise<T> => {
  const res = await fetch("/_api/live", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = superjson.parse(text);
  } catch {
    /* not JSON */
  }
  if (!res.ok) throw new Error(parsed?.message || "That didn't work. Please try again.");
  return parsed as T;
};
