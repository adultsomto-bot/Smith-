// Backend-only helper: answers Smith's chats through Google Gemini's free tier, using the owner's own free key
// (GEMINI_API_KEY). It speaks the same NDJSON events as the Floot AI path, so the app does not change.

import { db } from "./db";
import { sanitizeMemoryFact } from "./security";
import { fallbackSearch } from "./webFallback";
import type { ChatStreamEvent } from "../endpoints/chat_POST.schema";
import { LIVE_TOOLS, LIVE_TOOL_LABELS, isLiveTool, runLiveTool, serializeToolOutput, type ToolSource } from "./smithTools";

const API = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_TOOL_ROUNDS = 3;
const MAX_RUNTIME_MS = 4 * 60 * 1000;

type Message = {
  role: "user" | "assistant";
  content: string;
  attachments?: { kind: "image" | "pdf" | "text"; name: string; mime: string; dataUrl?: string; text?: string }[];
};

export type GeminiKind = "voice" | "stem" | "deep" | "hard" | "fast";

/** Models to try in order. If one is out of free quota or unavailable, the next one answers. */
function modelChain(kind: GeminiKind): string[] {
  switch (kind) {
    case "stem":
    case "deep":
      return ["gemini-3-flash-preview", "gemini-flash-lite-latest", "gemini-3.1-flash-lite"];
    case "voice":
      return ["gemini-flash-lite-latest", "gemini-3-flash-preview", "gemini-3.1-flash-lite"];
    default:
      return ["gemini-3-flash-preview", "gemini-flash-lite-latest", "gemini-3.1-flash-lite"];
  }
}

function thinkingFor(model: string, kind: GeminiKind): Record<string, unknown> | undefined {
  if (!model.includes("2.5")) return undefined; // Newer Gemini models choose their own thinking depth
  if (model.includes("pro")) return undefined; // Pro always thinks; let it decide how much
  if (model.includes("lite")) return { thinkingBudget: kind === "stem" || kind === "hard" ? 2048 : 0 };
  if (kind === "voice") return { thinkingBudget: 128 };
  if (kind === "stem") return { thinkingBudget: 8192 };
  if (kind === "hard" || kind === "deep") return { thinkingBudget: 4096 };
  return { thinkingBudget: 1024 };
}

// ---------------------------------------------------------------- request building

function parseDataUrl(dataUrl: string): { mime: string; data: string } | null {
  const m = /^data:([^;,]+)(?:;[^,]*)?;base64,(.*)$/s.exec(dataUrl);
  return m ? { mime: m[1], data: m[2] } : null;
}

function toContents(messages: Message[]): any[] {
  const contents: any[] = [];
  for (const m of messages) {
    if (m.role === "assistant") {
      if (!m.content.trim()) continue;
      contents.push({ role: "model", parts: [{ text: m.content }] });
      continue;
    }
    const parts: any[] = [];
    let sentPdf = false;
    let sentImage = false;
    for (const a of m.attachments ?? []) {
      const parsed = a.dataUrl ? parseDataUrl(a.dataUrl) : null;
      if (a.kind === "image" && parsed) {
        parts.push({ inlineData: { mimeType: parsed.mime, data: parsed.data } });
        sentImage = true;
      } else if (a.kind === "pdf" && parsed) {
        parts.push({ inlineData: { mimeType: "application/pdf", data: parsed.data } });
        sentPdf = true;
      } else if (a.kind === "text" && a.text != null) {
        parts.push({ text: `Attached file "${a.name}":\n\n${a.text}` });
      } else {
        parts.push({ text: `(The user attached "${a.name}" earlier in this chat, but it is no longer available to you.)` });
      }
    }
    const defaultAsk = sentPdf
      ? "(The user sent the attached document with no message. Read it all, then tell me what it is, summarise it, list the key points, numbers, dates and names, and say what I should do next. Offer a few helpful follow-ups.)"
      : sentImage
        ? "(The user sent the attached image with no message. Tell me what it shows, read out any text in it, explain what it means, and suggest what I could do with it.)"
        : "(no text)";
    parts.push({ text: m.content.trim() ? m.content : defaultAsk });
    contents.push({ role: "user", parts });
  }
  return contents;
}

/** Turns an OpenAI-style strict tool schema into the smaller schema dialect Gemini accepts. */
function cleanSchema(schema: any): any {
  if (Array.isArray(schema)) return schema.map(cleanSchema);
  if (!schema || typeof schema !== "object") return schema;
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === "additionalProperties" || key === "strict" || key === "$schema") continue;
    if (key === "type" && Array.isArray(value)) {
      const real = value.filter((t) => t !== "null");
      out.type = real[0] ?? "string";
      if (value.includes("null")) out.nullable = true;
      continue;
    }
    if (key === "enum" && Array.isArray(value)) {
      out.enum = value.filter((v) => v !== null);
      continue;
    }
    out[key] = cleanSchema(value);
  }
  return out;
}

export const REMEMBER_DECLARATION = {
  name: "remember",
  description:
    "Save one lasting fact or preference about the user so you can use it in future chats. Call it when the user explicitly asks you to remember something, or shares a durable personal fact or preference they would clearly want retained (name, role, language, units, tone, ongoing projects). Never save passwords, card or ID numbers, or other secrets, and do not save trivia or one-off details. Write the fact as a short statement such as 'Prefers metric units'. Write one short sentence confirming it to the user BEFORE calling this tool.",
  parameters: {
    type: "object",
    properties: { fact: { type: "string", description: "The fact to remember, under 200 characters." } },
    required: ["fact"],
  },
};

export const SEARCH_DECLARATION = {
  name: "search_web",
  description:
    "Search the web for current or recent information (news, scores, releases, laws, who currently holds a role, anything you are unsure about). Returns a short researched answer with sources. Use it instead of guessing, and rephrase the query to be specific.",
  parameters: {
    type: "object",
    properties: { query: { type: "string", description: "A clear, specific search query." } },
    required: ["query"],
  },
};

function functionDeclarations(webSearch: boolean): any[] {
  const decls = (LIVE_TOOLS as any[]).map((t) => ({
    name: t.name,
    description: t.description,
    parameters: cleanSchema(t.parameters),
  }));
  decls.push(REMEMBER_DECLARATION);
  if (webSearch) decls.push(SEARCH_DECLARATION);
  return decls;
}

// ---------------------------------------------------------------- transport

async function openStream(
  apiKey: string,
  chain: string[],
  body: (model: string) => any,
  signal: AbortSignal,
  report?: (a: GeminiAttempt) => void,
): Promise<{ res: Response; model: string } | { failed: number }> {
  let lastStatus = 0;
  for (const model of chain) {
    const t0 = Date.now();
    try {
      // A model that has not started answering after 30 seconds is skipped, so the next one can take over.
      const ctl = new AbortController();
      signal.addEventListener("abort", () => ctl.abort());
      const timer = setTimeout(() => ctl.abort(), 30_000);
      const res = await fetch(`${API}/${model}:streamGenerateContent?alt=sse`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body(model)),
        signal: ctl.signal,
      }).finally(() => clearTimeout(timer));
      if (res.ok && res.body) {
        report?.({ model, ok: true, status: res.status, ms: Date.now() - t0 });
        return { res, model };
      }
      report?.({ model, ok: false, status: res.status, ms: Date.now() - t0 });
      lastStatus = res.status;
      let detail = "";
      try {
        detail = (await res.text()).slice(0, 300);
      } catch {
        // ignore
      }
      console.error(`gemini ${model} answered ${res.status}: ${detail}`);
      // A rejected key will fail on every model, so stop trying.
      if (res.status === 401 || res.status === 403) return { failed: res.status };
    } catch (err) {
      if ((err as { name?: string } | null)?.name === "AbortError" && signal.aborted) return { failed: 0 };
      console.error(`gemini ${model} request failed`, err);
    }
  }
  return { failed: lastStatus };
}

export async function* readEvents(res: Response): AsyncGenerator<any> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        const json = line.slice(5).trim();
        if (!json || json === "[DONE]") continue;
        try {
          yield JSON.parse(json);
        } catch {
          // a broken fragment: skip it
        }
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // already closed
    }
  }
}

/**
 * Turns Gemini's grounding data into source cards. The snippet is the sentence of the answer that this source backs
 * up, and "checked" is the day Smith looked it up (Gemini does not report a page's own publish date).
 */
export function groundedSources(meta: any): ToolSource[] {
  const checked = new Date().toISOString().slice(0, 10);
  const chunks: any[] = meta?.groundingChunks ?? [];
  const snippets = new Map<number, string>();
  for (const sup of meta?.groundingSupports ?? []) {
    const text = String(sup?.segment?.text ?? "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    for (const i of sup?.groundingChunkIndices ?? []) {
      if (typeof i === "number" && !snippets.has(i)) snippets.set(i, text.length > 220 ? `${text.slice(0, 217)}...` : text);
    }
  }
  const out: ToolSource[] = [];
  chunks.forEach((chunk, i) => {
    if (!chunk?.web?.uri) return;
    out.push({ url: String(chunk.web.uri), title: String(chunk.web.title || chunk.web.uri), checked, ...(snippets.has(i) ? { snippet: snippets.get(i) } : {}) });
  });
  return out;
}

let geminiSearchBlockedUntil = 0;
export let lastSearchProblem = "";

/** The web search tool: a grounded Gemini call, with backup searches when Google's is limited or down. */
export async function runSearch(apiKey: string, query: string): Promise<{ output: unknown; sources: ToolSource[] }> {
  if (apiKey && Date.now() >= geminiSearchBlockedUntil) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);
    try {
      for (const model of ["gemini-3-flash-preview", "gemini-flash-lite-latest"]) {
        const res = await fetch(`${API}/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [{ text: `Search the web and answer with the key facts, names, numbers and dates. Be concise and say when sources disagree.\n\nQuery: ${query}` }],
              },
            ],
            tools: [{ googleSearch: {} }],
            generationConfig: { maxOutputTokens: 4000 },
          }),
        });
        if (!res.ok) {
          lastSearchProblem = `Google search ${model} answered ${res.status}`;
          console.error(`gemini search ${model} answered ${res.status}`);
          // Rate limit or no access: stop asking Google for a couple of minutes and use the backups.
          if (res.status === 429 || res.status === 403) geminiSearchBlockedUntil = Date.now() + 120_000;
          continue;
        }
        const data: any = await res.json();
        const cand = data?.candidates?.[0];
        const text = (cand?.content?.parts ?? []).map((p: any) => p.text ?? "").join("").trim();
        const sources = groundedSources(cand?.groundingMetadata);
        if (text) {
          lastSearchProblem = "";
          return { output: { query, answer: text }, sources };
        }
      }
    } catch {
      lastSearchProblem = "Google search timed out";
    } finally {
      clearTimeout(timer);
    }
  }
  if (lastSearchProblem) {
    const value = `${new Date().toISOString()}|${lastSearchProblem}`;
    void db.insertInto("appSettings").values({ key: "search.problem", value }).onConflict((oc) => oc.column("key").doUpdateSet({ value })).execute().catch(() => undefined);
  }
  const backup = await fallbackSearch(query);
  if (backup) return backup;
  return {
    output: {
      error: "Every web search was unreachable just now.",
      advice: "Tell the user the live search failed. You may still answer from your own knowledge, but say clearly that it was NOT checked against live sources, and mark claims as unverified.",
    },
    sources: [],
  };
}

// ---------------------------------------------------------------- the reply

export type GeminiAttempt = { model: string; ok: boolean; status: number; ms: number };

export type GeminiOptions = {
  apiKey: string;
  /** Only these models may be used (the owner can switch models off in the dashboard). */
  allowedModels?: string[];
  /** Called for every model tried, so the router can record real usage. */
  onAttempt?: (a: GeminiAttempt) => void;
  instructions: string;
  messages: Message[];
  kind: GeminiKind;
  webSearch: boolean;
  userId?: number;
  userImages?: string[];
  /** Maths, physics and chemistry: Gemini's own Python sandbox calculates and checks the answer. */
  runCode: boolean;
  maxTokens: number;
};

/**
 * Starts a streamed reply. Returns null when Gemini cannot answer right now (no key access, out of free quota),
 * so the caller can fall back to another provider before anything is sent to the browser.
 */
export async function startGeminiReply(opts: GeminiOptions): Promise<Response | null> {
  const controller = new AbortController();
  const startedAt = Date.now();
  const contents = toContents(opts.messages);
  const tools: any[] = opts.runCode ? [{ codeExecution: {} }] : [{ functionDeclarations: functionDeclarations(opts.webSearch) }];
  const chain = modelChain(opts.kind).filter((m) => !opts.allowedModels || opts.allowedModels.includes(m));

  const makeBody = (model: string, history: any[]) => {
    const thinking = thinkingFor(model, opts.kind);
    return {
      systemInstruction: { parts: [{ text: opts.instructions }] },
      contents: history,
      tools,
      generationConfig: {
        maxOutputTokens: Math.min(opts.maxTokens, 32000),
        ...(thinking ? { thinkingConfig: thinking } : {}),
      },
    };
  };

  const first = await openStream(opts.apiKey, chain, (m) => makeBody(m, contents), controller.signal, opts.onAttempt);
  if ("failed" in first) return null;

  const encoder = new TextEncoder();
  let cancelled = false;

  const body = new ReadableStream<Uint8Array>({
    async start(streamController) {
      const send = (event: ChatStreamEvent) => {
        if (cancelled) return;
        try {
          streamController.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          cancelled = true;
          controller.abort();
        }
      };

      let history = contents;
      let toolsUsed = false;
      let current: { res: Response; model: string } = first;
      let sawText = false;
      let wroteStatus = false;
      let needsGap = false;
      let finishReason = "";
      let blocked = false;
      const sources = new Map<string, ToolSource>();
      const addSources = (list: ToolSource[]) => {
        for (const s of list) if (s.url && !sources.has(s.url)) sources.set(s.url, { ...s, title: s.title || s.url });
      };

      try {
        for (let round = 0; ; round++) {
          const modelParts: any[] = [];
          let spoken = "";
          let recoveries = 0;
          for (;;) {
          try {
          for await (const chunk of readEvents(current.res)) {
            if (cancelled || Date.now() - startedAt > MAX_RUNTIME_MS) break;
            if (chunk?.promptFeedback?.blockReason) blocked = true;
            const cand = chunk?.candidates?.[0];
            for (const part of cand?.content?.parts ?? []) {
              modelParts.push(part);
              if (part.thought) continue;
              if (part.executableCode) {
                send({ type: "status", status: "running" });
                wroteStatus = false;
              }
              if (typeof part.text === "string" && part.text) {
                if (needsGap) {
                  needsGap = false;
                  send({ type: "delta", text: "\n\n" });
                }
                sawText = true;
                spoken += part.text;
                if (!wroteStatus) {
                  wroteStatus = true;
                  send({ type: "status", status: "writing" });
                }
                send({ type: "delta", text: part.text });
              }
            }
            if (cand?.finishReason) finishReason = cand.finishReason;
            addSources(groundedSources(cand?.groundingMetadata));
          }
          break;
          } catch (err) {
            // The connection dropped part-way. If the person already has some of the answer, ask Gemini (any model
            // in the chain) to carry on from exactly that point instead of showing an error.
            if (cancelled || recoveries >= 2 || !spoken.trim() || modelParts.some((p) => p.functionCall)) throw err;
            recoveries += 1;
            console.error("gemini cut off, recovering", err);
            const resume = [
              ...history,
              { role: "model", parts: [{ text: spoken }] },
              { role: "user", parts: [{ text: "Your previous reply was cut off by a connection problem. Continue it from exactly where it stopped. Do not repeat or summarise anything already written, do not apologise and do not start over." }] },
            ];
            const next = await openStream(opts.apiKey, [current.model, ...chain.filter((m) => m !== current.model)], (m) => makeBody(m, resume), controller.signal);
            if ("failed" in next) throw err;
            current = next;
            modelParts.length = 0;
          }
          }
          if (cancelled) return;

          const calls = modelParts.filter((p) => p.functionCall);
          if (calls.length === 0 || round >= MAX_TOOL_ROUNDS) break;

          const labels = new Set<string>();
          for (const c of calls) {
            const name = String(c.functionCall.name);
            if (name === "search_web") send({ type: "status", status: "searching", query: String(c.functionCall.args?.query ?? "").slice(0, 200) });
            else if (isLiveTool(name)) labels.add(LIVE_TOOL_LABELS[name] ?? "Looking that up");
          }
          if (labels.size > 0) send({ type: "status", status: "fetching", label: Array.from(labels).join(" and ").slice(0, 120) });
          wroteStatus = false;

          const toolsUsedBefore = toolsUsed;
          if (calls.some((x) => String(x.functionCall.name) !== "remember")) toolsUsed = true;
          const responses = await Promise.all(
            calls.map(async (c) => {
              const toolsUsed = toolsUsedBefore;
              const name = String(c.functionCall.name);
              const args = c.functionCall.args ?? {};
              if (name === "remember") {
                const fact = toolsUsed || calls.some((x) => String(x.functionCall.name) !== "remember") ? null : sanitizeMemoryFact(args.fact);
                if (fact) send({ type: "memory", fact });
                return { functionResponse: { name, response: fact ? { saved: true } : { saved: false, reason: "Not saved." } } };
              }
              if (name === "search_web") {
                const found = await runSearch(opts.apiKey, String(args.query ?? ""));
                addSources(found.sources);
                return { functionResponse: { name, response: { result: serializeToolOutput(found.output) } } };
              }
              const outcome = await runLiveTool(name, args, { userId: opts.userId, images: opts.userImages });
              if (outcome.sources) addSources(outcome.sources);
              for (const img of outcome.images ?? []) send({ type: "image", id: crypto.randomUUID(), dataUrl: img.dataUrl, caption: img.caption, url: img.url });
              return { functionResponse: { name, response: { result: serializeToolOutput(outcome.output) } } };
            }),
          );
          if (cancelled) return;

          // Keep the model's own turn exactly as it came back, then add what the tools found.
          history = [...history, { role: "model", parts: modelParts }, { role: "user", parts: responses }];
          if (sawText) needsGap = true;
          const next = await openStream(opts.apiKey, [current.model, ...chain.filter((m) => m !== current.model)], (m) => makeBody(m, history), controller.signal);
          if ("failed" in next) {
            send({ type: "error", message: "Smith is very busy right now. Please try again in a minute." });
            return;
          }
          current = next;
        }

        if (!sawText) {
          send({
            type: "delta",
            text: blocked || finishReason === "SAFETY" ? "Sorry, I can't help with that request." : "Sorry, I couldn't put an answer together that time. Please try again.",
          });
        }
        if (sources.size > 0) send({ type: "sources", sources: Array.from(sources.values()).slice(0, 12) });
        send({ type: "done", incomplete: finishReason === "MAX_TOKENS" });
      } catch (err) {
        console.error("gemini stream failed", err);
        send({ type: "error", message: "The connection dropped while Smith was writing." });
      } finally {
        try {
          streamController.close();
        } catch {
          // already closed
        }
      }
    },
    cancel() {
      cancelled = true;
      controller.abort();
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

/** One short, non-streamed Gemini call (chat titles, transcription). Returns null if Gemini can't answer. */
export async function geminiOnce(
  apiKey: string,
  parts: any[],
  opts: { system?: string; models?: string[]; maxTokens?: number } = {},
): Promise<string | null> {
  for (const model of opts.models ?? ["gemini-flash-lite-latest", "gemini-3-flash-preview"]) {
    try {
      const res = await fetch(`${API}/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        signal: AbortSignal.timeout(25_000),
        body: JSON.stringify({
          ...(opts.system ? { systemInstruction: { parts: [{ text: opts.system }] } } : {}),
          contents: [{ role: "user", parts }],
          generationConfig: { maxOutputTokens: Math.max(opts.maxTokens ?? 1024, 2048) },
        }),
      });
      if (!res.ok) {
        console.error(`gemini once ${model} answered ${res.status}`);
        continue;
      }
      const data: any = await res.json();
      const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("").trim();
      if (text || text === "") return text;
    } catch (err) {
      console.error(`gemini once ${model} failed`, err);
    }
  }
  return null;
}

