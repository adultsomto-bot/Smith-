import { z } from "zod";
import superjson from "superjson";

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("mine") }),
  z.object({ op: z.literal("create"), name: z.string().min(2).max(60) }),
  z.object({ op: z.literal("join"), code: z.string().min(4).max(12) }),
  z.object({ op: z.literal("open"), code: z.string().min(4).max(12) }),
  z.object({ op: z.literal("post"), code: z.string().min(4).max(12), kind: z.enum(["note", "deadline", "question", "link"]), text: z.string().min(1).max(600), due: z.string().max(10).optional() }),
  z.object({ op: z.literal("unpost"), code: z.string().min(4).max(12), id: z.number().int() }),
  z.object({ op: z.literal("leave"), code: z.string().min(4).max(12) }),
]);

export type ClassRow = { code: string; name: string; mine: boolean; members: number };
export type ClassPost = { id: number; kind: "note" | "deadline" | "question" | "link"; text: string; due: string | null; by: string; mine: boolean; at: string };
export type ClassView = { code: string; name: string; owner: boolean; members: string[]; posts: ClassPost[] };

export const postClass = async <T,>(body: z.input<typeof schema>): Promise<T> => {
  const res = await fetch("/_api/class", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
  const text = await res.text();
  let parsed: any = null;
  try { parsed = superjson.parse(text); } catch { /* not JSON */ }
  if (!res.ok) throw new Error(parsed?.message || "That didn't work. Please try again.");
  return parsed as T;
};
