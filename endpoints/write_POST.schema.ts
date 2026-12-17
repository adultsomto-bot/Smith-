import { z } from "zod";
import superjson from "superjson";

export const schema = z.object({
  mode: z.enum(["proofread", "improve", "feedback", "paraphrase", "summarise"]),
  text: z.string().min(20, "Paste a bit more text first.").max(7000, "That's too long. Paste up to about 1,000 words at a time."),
  brief: z.string().max(1500).default(""),
  level: z.enum(["secondary school", "university", "professional"]).default("university"),
});
export type Input = z.input<typeof schema>;

export async function postWrite(body: Input): Promise<{ markdown: string }> {
  const res = await fetch("/_api/write", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
  const text = await res.text();
  let data: any;
  try { data = superjson.parse(text); } catch { data = null; }
  if (!res.ok) throw new Error(data?.message ?? "Something went wrong. Please try again.");
  return data;
}
