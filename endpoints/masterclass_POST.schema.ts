import { z } from "zod";
import superjson from "superjson";

export const LEVELS = ["beginner", "school", "university", "advanced"] as const;
export const LANGS = ["auto", "English", "Igbo", "Yoruba", "Hausa", "Nigerian Pidgin", "French"] as const;

export const schema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("outline"),
    topic: z.string().trim().min(2, "Type a topic first.").max(200),
    level: z.enum(LEVELS).default("school"),
    language: z.enum(LANGS).default("auto"),
    depth: z.enum(["quick", "full"]).default("full"),
  }),
  z.object({
    op: z.literal("lesson"),
    topic: z.string().trim().min(2).max(200),
    level: z.enum(LEVELS).default("school"),
    language: z.enum(LANGS).default("auto"),
    outline: z.array(z.string().max(120)).min(1).max(12),
    index: z.number().int().min(0).max(11),
  }),
]);
export type Input = z.input<typeof schema>;
export type Outline = { title: string; summary: string; lessons: { title: string; goal: string }[] };

async function call<T>(body: Input): Promise<T> {
  const res = await fetch("/_api/masterclass", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
  const text = await res.text();
  let data: any;
  try { data = superjson.parse(text); } catch { data = null; }
  if (!res.ok) throw new Error(data?.message ?? "Something went wrong. Please try again.");
  return data as T;
}
export const postOutline = (b: Omit<Extract<Input, { op: "outline" }>, "op">) => call<Outline>({ op: "outline", ...b });
export const postLesson = (b: Omit<Extract<Input, { op: "lesson" }>, "op">) => call<{ markdown: string; figs: { url: string; page: string; credit: string; caption: string; term: string }[] }>({ op: "lesson", ...b });
