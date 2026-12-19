import { z } from "zod";
import superjson from "superjson";
import type { Course } from "../../helpers/courses";

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("create"), course: z.unknown() }),
  z.object({ op: z.literal("get"), code: z.string().min(4).max(20) }),
]);

export const postCourseShare = async <T,>(body: z.input<typeof schema>): Promise<T> => {
  const res = await fetch("/_api/share/course", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
  const text = await res.text();
  let parsed: any = null;
  try { parsed = superjson.parse(text); } catch { /* not JSON */ }
  if (!res.ok) throw new Error(parsed?.message || "That didn't work. Please try again.");
  return parsed as T;
};
export type SharedCourse = { code: string; course: Course };
