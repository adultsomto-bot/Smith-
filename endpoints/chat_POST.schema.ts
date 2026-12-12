import { z } from "zod";
import superjson from "superjson";

export const attachmentSchema = z.object({
  kind: z.enum(["image", "pdf", "text"]),
  name: z.string().max(200),
  mime: z.string().max(100),
  dataUrl: z.string().max(6_000_000).optional(),
  text: z.string().max(120_000).optional(),
});

export const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(60_000),
  attachments: z.array(attachmentSchema).max(8).optional(),
});

export const schema = z.object({
  messages: z.array(messageSchema).min(1).max(80),
  mode: z.enum(["fast", "deep", "code"]),
  webSearch: z.boolean(),
  /** Set when the message came from a one-tap action under a reply (counted for the admin dashboard). */
  quickAction: z.enum(["shorter", "simpler", "detailed", "translate", "continue", "voice", "factcheck", "timeline", "summary", "flashcards"]).optional(),
  profile: z.object({
    name: z.string().max(60).optional(),
    instructions: z.string().max(2000).optional(),
    persona: z.enum(["default", "tutor", "writer", "coach", "analyst", "friend"]).optional(),
    style: z.enum(["concise", "balanced", "detailed"]),
    memories: z.array(z.string().max(400)).max(50),
    /** The active project's stack, structure and goals, written by the person. */
    project: z.string().max(3500).optional(),
    /** Entries from the research notebooks the person switched on for Smith to use. */
    notebooks: z.string().max(12000).optional(),
  }),
  clientTime: z.object({
    iso: z.string().max(40),
    timeZone: z.string().max(60),
  }),
});

export type InputType = z.infer<typeof schema>;

/** One newline-delimited JSON event in the streamed response. */
export type ChatStreamEvent =
  | { type: "status"; status: "searching" | "writing" | "running" | "fetching"; query?: string; label?: string }
  | { type: "mode"; mode: "fast" | "deep" | "code" }
  | { type: "delta"; text: string }
  | { type: "sources"; sources: { url: string; title: string; snippet?: string; checked?: string }[] }
  | { type: "image"; id: string; dataUrl: string; caption: string; url: string }
  | { type: "memory"; fact: string }
  | { type: "done"; incomplete?: boolean }
  | { type: "error"; message: string; code?: string };

export type OutputType = ChatStreamEvent;

/** Streaming endpoint: returns the raw Response so the caller can read the NDJSON body. */
export const postChat = async (
  body: z.infer<typeof schema>,
  init?: RequestInit,
): Promise<Response> => {
  const validatedInput = schema.parse(body);
  return fetch(`/_api/chat`, {
    method: "POST",
    body: superjson.stringify(validatedInput),
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
};
