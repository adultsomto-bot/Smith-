import { z } from "zod";

export const schema = z.object({
  /** One short piece of speech (a sentence or two). */
  text: z.string().min(1).max(220),
  voice: z.enum(["female", "male", "boy", "girl"]),
});

export type InputType = z.infer<typeof schema>;

export class SpeakFallback extends Error {}

/**
 * Asks the server for a natural-sounding voice. Resolves with the audio, or rejects with SpeakFallback when the free
 * daily voice time is used up (the caller then uses the phone's own voice instead).
 */
export const postSpeak = async (body: InputType, init?: RequestInit): Promise<Blob> => {
  const input = schema.parse(body);
  const result = await fetch(`/_api/speak`, {
    method: "POST",
    body: JSON.stringify(input),
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!result.ok) throw new SpeakFallback(`voice unavailable (${result.status})`);
  const blob = await result.blob();
  if (blob.size < 200) throw new SpeakFallback("empty audio");
  return blob;
};
