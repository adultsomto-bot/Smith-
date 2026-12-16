import superjson from "superjson";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { geminiOnce } from "../helpers/geminiChat";
import { getEnv } from "../helpers/env";
import { schema, type OutputType } from "./title_POST.schema";

function fallbackTitle(text: string): string {
  const words = text.replace(/\s+/g, " ").trim().split(" ").slice(0, 6).join(" ");
  return words ? words.slice(0, 48) : "New chat";
}

// At most 12 AI-written titles a minute per person; beyond that the first words of the question are used.
const tb = new Map<number, number[]>();
function titleLimited(id: number) {
  const now = Date.now();
  if (tb.size > 500) tb.clear();
  const a = (tb.get(id) ?? []).filter((t) => now - t < 60_000);
  a.push(now);
  tb.set(id, a);
  return a.length > 12;
}

export async function handle(request: Request) {
  // Only signed-in people can ask for titles.
  let uid = 0;
  try {
    uid = (await getServerUserSession(request)).user.id;
  } catch {
    return new Response(superjson.stringify({ error: "Please sign in." }), { status: 401 });
  }
  try {
    const json = superjson.parse(await request.text());
    const input = schema.parse(json);
    let title = fallbackTitle(input.userText);

    // Free path: Gemini writes the title with the owner's key. If it is not
    // available the first words of the question are used instead.
    try {
      const key = (getEnv("GEMINI_API_KEY") ?? "").trim();
      if (key && !titleLimited(uid)) {
        const out = await geminiOnce(
          key,
          [
            {
              text: `Write a short title (2 to 5 words) that names the topic of this chat. Use the same language as the user. No quotes, no trailing punctuation, no emoji. Reply with the title only.\n\nUser: ${input.userText.slice(0, 1500)}\n\nAssistant: ${input.assistantText.slice(0, 1500)}`,
            },
          ],
          { maxTokens: 40 },
        );
        const text = String(out ?? "")
          .replace(/^["'“‘\s]+|["'”’.\s]+$/g, "")
          .replace(/\s+/g, " ")
          .trim();
        if (text) title = text.slice(0, 60);
      }
    } catch (err) {
      // Titles are a nicety: a hiccup falls back to the first words.
      console.error("title generation failed", err);
    }

    return new Response(superjson.stringify({ title } satisfies OutputType));
  } catch (error) {
    const message = "Invalid request";
    return new Response(superjson.stringify({ error: message }), { status: 400 });
  }
}
