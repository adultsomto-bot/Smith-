import { z } from "zod";
import superjson from "superjson";
import type { SharedChat } from "../../helpers/sharedChats";

export const schema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("create"),
    title: z.string().max(120),
    messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20_000) })).min(1).max(120),
  }),
  z.object({ op: z.literal("get"), code: z.string().min(4).max(20) }),
  z.object({ op: z.literal("mine") }),
  z.object({ op: z.literal("remove"), code: z.string().min(4).max(20) }),
]);

export const postChatShare = async <T,>(body: z.input<typeof schema>): Promise<T> => {
  const res = await fetch("/_api/share/chat", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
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
export type { SharedChat };
