import { z } from "zod";
import superjson from "superjson";

export const memoryItem = z.object({ id: z.string().max(64), text: z.string().min(1).max(400) });

export const schema = z.object({
  /** What this device currently holds. Items flagged isNew were added here since the last sync. */
  items: z.array(memoryItem.extend({ isNew: z.boolean().optional() })).max(60),
  /** Lower-case text of memories this device deleted since the last sync. */
  removed: z.array(z.string().max(400)).max(100),
});

export type InputType = z.infer<typeof schema>;
export type OutputType = { items: { id: string; text: string }[]; removed: string[] };

export const postMemory = async (body: InputType, init?: RequestInit): Promise<OutputType> => {
  const validated = schema.parse(body);
  const result = await fetch(`/_api/memory`, {
    method: "POST",
    body: superjson.stringify(validated),
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!result.ok) throw new Error("Memory sync failed");
  return superjson.parse<OutputType>(await result.text());
};
