import { z } from "zod";
import superjson from "superjson";

export const QUESTION_COUNT = 35;
export const COUNTS = [10, 20, 35] as const;
export type Difficulty = "normal" | "hard" | "brutal";
export const LANGUAGES = ["auto", "English", "Igbo", "Yoruba", "Hausa", "Nigerian Pidgin", "French"] as const;
export type StudyLanguage = (typeof LANGUAGES)[number];

export const schema = z.object({
  /** Up to three PDFs (data URLs) and/or pasted notes. */
  files: z
    .array(z.object({ name: z.string().max(200), dataUrl: z.string().max(5_200_000), role: z.enum(["auto", "notes", "past"]).default("auto") }))
    .max(3)
    .default([]),
  notes: z.string().max(60_000).optional(),
  /** Optional steer, like "focus on chapter 3" or "harder questions". */
  focus: z.string().max(300).optional(),
  /** How many questions (10, 20 or 35). */
  count: z.union([z.literal(10), z.literal(20), z.literal(35)]).default(35),
  difficulty: z.enum(["normal", "hard", "brutal"]).default("hard"),
  language: z.enum(LANGUAGES).default("auto"),
});

export type StudyQuestion = {
  q: string;
  options: string[];
  /** Index (0-3) of the correct option. */
  answer: number;
  /** The worked solution, step by step. */
  explanation: string;
  topic: string;
};

export type StudySet = { kind: "notes" | "past"; title: string; questions: StudyQuestion[] };

export const postStudy = async (body: z.input<typeof schema>): Promise<StudySet> => {
  const res = await fetch("/_api/study", {
    method: "POST",
    body: superjson.stringify(body),
    headers: { "Content-Type": "application/json" },
    credentials: "include",
  });
  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = superjson.parse(text);
  } catch {
    // not JSON
  }
  if (!res.ok) throw new Error(parsed?.message || `Study mode could not start (code ${res.status}).`);
  return parsed as StudySet;
};
