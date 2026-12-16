import { z } from "zod";
import superjson from "superjson";

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("me") }),
  z.object({ op: z.literal("list") }),
  z.object({ op: z.literal("add"), email: z.string().trim().email("Enter a valid email.").max(200) }),
  z.object({ op: z.literal("remove"), email: z.string().trim().max(200) }),
]);

async function call<T>(body: z.input<typeof schema>): Promise<T> {
  const res = await fetch("/_api/admin/helpers", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
  const text = await res.text();
  if (!res.ok) {
    let m = "Something went wrong.";
    try { m = superjson.parse<{ message?: string }>(text).message ?? m; } catch { /* keep default */ }
    throw new Error(m);
  }
  return superjson.parse<T>(text);
}
export const helperMe = () => call<{ helper: boolean }>({ op: "me" });
export const helperList = () => call<string[]>({ op: "list" });
export const helperAdd = (email: string) => call<string[]>({ op: "add", email });
export const helperRemove = (email: string) => call<string[]>({ op: "remove", email });
