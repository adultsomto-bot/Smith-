import { z } from "zod";
import superjson from "superjson";

export const LEVELS = ["beginner", "school", "university", "advanced"] as const;
export const LANGS = ["auto", "English", "Igbo", "Yoruba", "Hausa", "Nigerian Pidgin", "French"] as const;

export const MODES = ["simpler", "analogy", "examples", "exam", "steps"] as const;
const base = { topic: z.string().trim().min(2).max(200), level: z.enum(LEVELS).default("school"), language: z.enum(LANGS).default("auto") };

export const schema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("outline"),
    topic: z.string().trim().min(2, "Type a topic first.").max(200),
    level: z.enum(LEVELS).default("school"),
    language: z.enum(LANGS).default("auto"),
    depth: z.enum(["quick", "full"]).default("full"),
    notes: z.string().max(6000).optional(),
  }),
  z.object({
    op: z.literal("lesson"),
    topic: z.string().trim().min(2).max(200),
    level: z.enum(LEVELS).default("school"),
    language: z.enum(LANGS).default("auto"),
    outline: z.array(z.string().max(120)).min(1).max(12),
    index: z.number().int().min(0).max(11),
    notes: z.string().max(6000).optional(),
  }),
  z.object({ op: z.literal("explain"), ...base, lessonTitle: z.string().max(120), lesson: z.string().max(14000), mode: z.enum(MODES) }),
  z.object({ op: z.literal("ask"), ...base, lessonTitle: z.string().max(120), lesson: z.string().max(14000), question: z.string().trim().min(2, "Type your question first.").max(600) }),
  z.object({ op: z.literal("revision"), ...base, lessons: z.array(z.object({ title: z.string().max(120), text: z.string().max(1800) })).min(1).max(12) }),
  z.object({ op: z.literal("exam"), ...base, lessons: z.array(z.object({ title: z.string().max(120), text: z.string().max(1800) })).min(1).max(12), weak: z.string().max(400).optional() }),
  z.object({ op: z.literal("quiz"), ...base, lessonTitle: z.string().max(120), lesson: z.string().max(14000), weak: z.string().max(400).optional() }),
]);
export type Input = z.input<typeof schema>;
export type QuizQ = { q: string; options: string[]; answer: number; why: string; lesson?: number };
export type QuizResult = { lesson?: number; ok: boolean };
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
export const postExplain = (b: Omit<Extract<Input, { op: "explain" }>, "op">) => call<{ markdown: string }>({ op: "explain", ...b });
export const postAsk = (b: Omit<Extract<Input, { op: "ask" }>, "op">) => call<{ markdown: string }>({ op: "ask", ...b });
export const postQuiz = (b: Omit<Extract<Input, { op: "quiz" }>, "op">) => call<{ questions: QuizQ[] }>({ op: "quiz", ...b });
export const postRevision = (b: Omit<Extract<Input, { op: "revision" }>, "op">) => call<{ markdown: string }>({ op: "revision", ...b });
export const postExam = (b: Omit<Extract<Input, { op: "exam" }>, "op">) => call<{ questions: QuizQ[] }>({ op: "exam", ...b });
