import { z } from "zod";
import superjson from "superjson";

export const schema = z.discriminatedUnion("op", [
  /** Tells the server how the person's study streak stands, so a reminder can be sent when it is at risk. */
  z.object({ op: z.literal("sync"), streak: z.number().int().min(0).max(5000), lastDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")) }),
  z.object({ op: z.literal("get") }),
  z.object({ op: z.literal("remind"), on: z.boolean() }),
]);
export type StudyProgress = { remind: boolean; known: boolean };

export const postProgress = async (body: z.input<typeof schema>): Promise<StudyProgress> => {
  const res = await fetch("/_api/study/progress", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
  if (!res.ok) throw new Error("Couldn't save that.");
  return superjson.parse<StudyProgress>(await res.text());
};
