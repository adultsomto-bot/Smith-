import { z } from "zod";
import superjson from "superjson";

export const SUPPORT_CATEGORIES = ["idea", "bug", "question", "praise"] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

export const schema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("send"),
    category: z.enum(SUPPORT_CATEGORIES),
    body: z.string().trim().min(5, "Write at least a few words.").max(2000, "Keep it under 2000 characters."),
  }),
  // Lists the person's own messages with the developer's replies, and marks the replies as read.
  z.object({ op: z.literal("mine") }),
]);

export type InputType = z.input<typeof schema>;

export interface SupportThreadItem {
  id: number;
  category: SupportCategory;
  body: string;
  createdAt: Date;
  adminReply: string | null;
  repliedAt: Date | null;
}

export type OutputType = { ok: true } | { items: SupportThreadItem[] };

async function call(body: InputType): Promise<OutputType> {
  const validated = schema.parse(body);
  const result = await fetch(`/_api/support`, {
    method: "POST",
    body: superjson.stringify(validated),
    headers: { "Content-Type": "application/json" },
    credentials: "include",
  });
  const text = await result.text();
  if (!result.ok) {
    let message = "Something went wrong. Please try again.";
    try {
      message = superjson.parse<{ message?: string }>(text).message ?? message;
    } catch {
      // keep the default message
    }
    throw new Error(message);
  }
  return superjson.parse<OutputType>(text);
}

export const sendSupportMessage = async (category: SupportCategory, body: string) => {
  await call({ op: "send", category, body });
};

export const getMySupportMessages = async (): Promise<SupportThreadItem[]> => {
  const result = await call({ op: "mine" });
  return "items" in result ? result.items : [];
};
