import { z } from "zod";
import superjson from "superjson";
import type { Figure } from "../../helpers/lessonImages";

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("overview") }),
  z.object({ op: z.literal("testPicture"), term: z.string().trim().min(3).max(80) }),
  z.object({ op: z.literal("clearPictures"), what: z.enum(["all", "misses"]) }),
  z.object({ op: z.literal("tidy") }),
  z.object({ op: z.literal("wipeToolData"), userId: z.number().int().positive() }),
]);

export type LearningOverview = {
  today: { teach: number; tutor: number; write: number };
  days: { day: string; teach: number; tutor: number; write: number }[];
  topUsers: { name: string; email: string; n: number }[];
  pictures: { found: number; misses: number };
  picSources: { name: string; n: number }[];
  recentMisses: { term: string; minutesAgo: number }[];
  sources: { gemini: number; unsplash: boolean; smithsonian: boolean; pixabay: boolean; pexels: boolean };
  sync: { people: number; megabytes: number; top: { userId: number; name: string; email: string; kb: number }[] };
};

async function call<T>(body: z.input<typeof schema>): Promise<T> {
  const res = await fetch("/_api/admin/learning", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
  const text = await res.text();
  if (!res.ok) {
    let m = "Something went wrong.";
    try { m = superjson.parse<{ message?: string }>(text).message ?? m; } catch { /* keep default */ }
    throw new Error(m);
  }
  return superjson.parse<T>(text);
}
export const learningOverview = () => call<LearningOverview>({ op: "overview" });
export const learningTestPicture = (term: string) => call<{ figure: Figure | null; checkerKeys: number }>({ op: "testPicture", term });
export const learningClearPictures = (what: "all" | "misses") => call<{ removed: number }>({ op: "clearPictures", what });
export const learningWipeToolData = (userId: number) => call<{ removed: number }>({ op: "wipeToolData", userId });

export type TidyResult = { removed: Record<string, number> };
export const learningTidy = () => call<TidyResult>({ op: "tidy" });
