import { z } from "zod";
import superjson from "superjson";

const question = z.object({
  q: z.string().min(3).max(1200),
  options: z.array(z.string().min(1).max(400)).length(4),
  answer: z.number().int().min(0).max(3),
  explanation: z.string().max(3000),
  topic: z.string().max(80),
});

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("create"), title: z.string().min(1).max(120), kind: z.enum(["notes", "past"]), questions: z.array(question).min(5).max(40) }),
  z.object({ op: z.literal("get"), code: z.string().min(4).max(16) }),
  z.object({
    op: z.literal("score"),
    code: z.string().min(4).max(16),
    correct: z.number().int().min(0).max(40),
    total: z.number().int().min(1).max(40),
    points: z.number().int().min(0).max(100_000),
    seconds: z.number().int().min(0).max(86_400),
  }),
  z.object({ op: z.literal("remove"), code: z.string().min(4).max(16) }),
  z.object({ op: z.literal("weekly") }),
]);

export type BoardRow = { name: string; percent: number; points: number; seconds: number; me: boolean };
export type SharedSet = {
  code: string;
  title: string;
  kind: "notes" | "past";
  by: string;
  mine: boolean;
  plays: number;
  questions: { q: string; options: string[]; answer: number; explanation: string; topic: string }[];
  board: BoardRow[];
};
export type WeeklyBoard = {
  board: { name: string; points: number; games: number; me: boolean }[];
  me: { rank: number; points: number; games: number } | null;
  /** When this week ends and the board starts again (Monday, Lagos time). */
  resetsAt: number;
};
export type ShareResult = { code: string } | SharedSet | { ok: true };

export const postShare = async <T,>(body: z.input<typeof schema>): Promise<T> => {
  const res = await fetch("/_api/study/share", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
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
