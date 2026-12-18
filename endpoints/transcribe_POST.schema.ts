import { z } from "zod";
import superjson from "superjson";

export const schema = z.object({
  /** Base64 audio (no data: prefix) of one short spoken phrase. */
  audio: z.string().min(100).max(4_500_000),
  mime: z.string().max(60),
  /** BCP-47 language hint such as "en-NG". Leave out to let the transcriber detect the language. */
  lang: z.string().max(16).optional(),
  /** What Smith just said, so names and terms in the reply are spelled right. */
  hint: z.string().max(400).optional(),
});

export type InputType = z.infer<typeof schema>;

export type OutputType = { text: string };

export const postTranscribe = async (body: InputType, init?: RequestInit): Promise<OutputType> => {
  const validatedInput = schema.parse(body);
  const result = await fetch(`/_api/transcribe`, {
    method: "POST",
    body: superjson.stringify(validatedInput),
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const text = await result.text();
  if (!result.ok) {
    let message = "Smith couldn't turn that into text. Please try again.";
    try {
      const errorObject = superjson.parse<{ error?: string }>(text);
      if (errorObject?.error) message = errorObject.error;
    } catch {
      // keep the default message
    }
    throw new Error(message);
  }
  return superjson.parse<OutputType>(text);
};
