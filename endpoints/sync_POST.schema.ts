import { z } from "zod";
import superjson from "superjson";

const messageSchema = z
  .object({
    id: z.string().max(64),
    role: z.enum(["user", "assistant"]),
    content: z.string().max(60_000),
    createdAt: z.number(),
    attachments: z
      .array(
        z.object({
          id: z.string().max(64),
          name: z.string().max(200),
          kind: z.enum(["image", "pdf", "text"]),
          mime: z.string().max(100),
          size: z.number(),
        }),
      )
      .max(8)
      .optional(),
  })
  .passthrough();

export const syncConversationSchema = z
  .object({
    id: z.string().max(64),
    title: z.string().max(200),
    createdAt: z.number(),
    updatedAt: z.number(),
    pinned: z.boolean().optional(),
    titled: z.boolean().optional(),
    messages: z.array(messageSchema).max(300),
  })
  .passthrough();

export const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("pull") }),
  z.object({
    op: z.literal("push"),
    conversations: z.array(syncConversationSchema).max(40),
    deleted: z.array(z.string().max(64)).max(300),
  }),
  /** Removes the cloud copy (used when someone turns syncing off). */
  z.object({ op: z.literal("wipe") }),
]);

export type InputType = z.infer<typeof schema>;
export type SyncConversation = z.infer<typeof syncConversationSchema>;

export type OutputType = {
  conversations: SyncConversation[];
  deleted: Record<string, number>;
};

export const postSync = async (body: InputType, init?: RequestInit): Promise<OutputType> => {
  const validatedInput = schema.parse(body);
  const result = await fetch(`/_api/sync`, {
    method: "POST",
    body: superjson.stringify(validatedInput),
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const text = await result.text();
  if (!result.ok) {
    let message = "Couldn't sync your chats.";
    try {
      const errorObject = superjson.parse<{ error?: string }>(text);
      if (errorObject?.error) message = errorObject.error;
    } catch {
      // keep default
    }
    throw new Error(message);
  }
  return superjson.parse<OutputType>(text);
};
