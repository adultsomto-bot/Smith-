import { z } from "zod";
import superjson from "superjson";
import { MAX_VALUE } from "../helpers/syncKeys";

const item = z.object({ key: z.string().max(60), value: z.string().max(MAX_VALUE), updatedAt: z.number() });
export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("pull") }),
  z.object({ op: z.literal("push"), items: z.array(item).min(1).max(20) }),
]);
export type Input = z.infer<typeof schema>;
export type UserDataItem = z.infer<typeof item>;
export type Output = { items: UserDataItem[] };

export async function postUserData(body: Input): Promise<Output> {
  const res = await fetch("/_api/userdata", { method: "POST", body: superjson.stringify(body), headers: { "Content-Type": "application/json" }, credentials: "include" });
  const text = await res.text();
  if (!res.ok) throw new Error("sync failed");
  return superjson.parse<Output>(text);
}
