import { z } from "zod";
import superjson from "superjson";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const entry = z.object({
  id: z.string().max(12),
  course: z.string().max(40),
  day: z.number().int().min(0).max(6),
  start: z.string().regex(HHMM),
  end: z.string().regex(HHMM),
  venue: z.string().max(40),
});

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("get") }),
  z.object({ op: z.literal("save"), entries: z.array(entry).max(60), remind: z.boolean() }),
]);
export type TimetableState = { entries: z.infer<typeof entry>[]; remind: boolean; known: boolean };

export const postTimetable = async (body: z.input<typeof schema>): Promise<TimetableState> => {
  const res = await fetch("/_api/timetable", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
  if (!res.ok) throw new Error("Couldn't save that.");
  return superjson.parse<TimetableState>(await res.text());
};
