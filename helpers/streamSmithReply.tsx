import { postChat, type ChatStreamEvent, type InputType } from "../endpoints/chat_POST.schema";

/** Streams Smith's reply as parsed events. Never throws for HTTP failures: they come back as an error event. */
export async function* streamSmithReply(
  body: InputType,
  signal: AbortSignal,
): AsyncGenerator<ChatStreamEvent> {
  const res = await postChat(body, { signal });

  if (!res.ok || !res.body) {
    let message = "Smith couldn't reply just now. Please try again.";
    let code: string | undefined;
    try {
      const parsed = JSON.parse(await res.text()) as { error?: string; code?: string };
      if (parsed.error) message = parsed.error;
      code = parsed.code;
    } catch {
      // keep the default message
    }
    yield { type: "error", message, code };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const parseLine = (line: string): ChatStreamEvent | null => {
    const trimmed = line.trim();
    if (!trimmed) return null;
    try {
      return JSON.parse(trimmed) as ChatStreamEvent;
    } catch {
      return null;
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const event = parseLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        if (event) yield event;
        newline = buffer.indexOf("\n");
      }
    }
    const tail = parseLine(buffer + decoder.decode());
    if (tail) yield tail;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}
