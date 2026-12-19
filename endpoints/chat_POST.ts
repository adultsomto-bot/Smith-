import { cacheKeyFor, cachedResponse, captureForCache, getCached } from "../helpers/replyCache";
import superjson from "superjson";
import { schema, type InputType, type ChatStreamEvent } from "./chat_POST.schema";
import { buildSmithInstructions } from "../helpers/smithInstructions";
import { routeReply, type Task } from "../helpers/aiRouter";
import {
  LIVE_TOOLS,
  LIVE_TOOL_LABELS,
  isLiveTool,
  runLiveTool,
  serializeToolOutput,
  type ToolSource,
} from "../helpers/smithTools";

const jsonHeaders = { "Content-Type": "application/json" };

/** How many times Smith may call live-data tools and then continue writing in one reply. */
const MAX_TOOL_ROUNDS = 3;
/** A reply never holds the server longer than this, so a stuck connection can't run up hosting time. */
const MAX_RUNTIME_MS = 8 * 60 * 1000;
/**
 * Per server instance. The address limit is generous because many phones on one mobile network share one address;
 * the per-person limit is the one that stops somebody from draining the free daily capacity.
 */
const RATE_LIMIT = { ip: 90, user: 15, windowMs: 60_000 };
/** Replies being written at the same moment on one server instance. More than this get a friendly "busy" answer. */
const MAX_ACTIVE_REPLIES = 100;

const rateBuckets = new Map<string, { count: number; resetAt: number }>();
let activeReplies = 0;

function hit(key: string | null, max: number): boolean {
  if (!key) return false;
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, bucket] of rateBuckets) if (bucket.resetAt <= now) rateBuckets.delete(k);
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_LIMIT.windowMs });
    return false;
  }
  bucket.count += 1;
  return bucket.count > max;
}

const isRateLimited = (ip: string | null) => hit(ip ? `ip:${ip}` : null, RATE_LIMIT.ip);

// Lets Smith save a lasting fact about the user. The browser stores it; the model
// only writes a short confirmation before calling, so the stream can simply end.
const REMEMBER_TOOL = {
  type: "function",
  name: "remember",
  description:
    "Save one lasting fact or preference about the user so you can use it in future chats. Call it when the user explicitly asks you to remember something, or shares a durable personal fact or preference they would clearly want retained (name, role, language, units, tone, ongoing projects). Never save passwords, card or ID numbers, or other secrets, and do not save trivia or one-off details. Write the fact as a short statement such as 'Prefers metric units'. Write one short sentence confirming it to the user BEFORE calling this tool.",
  parameters: {
    type: "object",
    properties: { fact: { type: "string", description: "The fact to remember, under 200 characters." } },
    required: ["fact"],
    additionalProperties: false,
  },
  strict: true,
};

function errorResponse(message: string, status: number, code?: string) {
  return new Response(JSON.stringify({ error: message, ...(code ? { code } : {}) }), {
    status,
    headers: jsonHeaders,
  });
}

function toInput(messages: InputType["messages"]) {
  const items: any[] = [];
  for (const m of messages) {
    if (m.role === "assistant") {
      if (!m.content.trim()) continue;
      items.push({
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text: m.content }],
      });
      continue;
    }
    const parts: any[] = [];
    for (const a of m.attachments ?? []) {
      if (a.kind === "image" && a.dataUrl) {
        parts.push({ type: "input_image", image_url: a.dataUrl });
      } else if (a.kind === "pdf" && a.dataUrl) {
        parts.push({ type: "input_file", filename: a.name, file_data: a.dataUrl });
      } else if (a.kind === "text" && a.text != null) {
        parts.push({
          type: "input_text",
          text: `Attached file "${a.name}":\n\n${a.text}`,
        });
      } else {
        parts.push({
          type: "input_text",
          text: `(The user attached "${a.name}" earlier in this chat, but it is no longer available to you.)`,
        });
      }
    }
    const attached = m.attachments ?? [];
    const sentPdf = attached.some((a) => a.kind === "pdf" && a.dataUrl);
    const sentImage = attached.some((a) => a.kind === "image" && a.dataUrl);
    // Files with no message: do the most useful thing instead of waiting for a question.
    const defaultAsk = sentPdf
      ? "(The user sent the attached document with no message. Read it all, then tell me what it is, summarise it, list the key points, numbers, dates and names, and say what I should do next. Offer a few helpful follow-ups.)"
      : sentImage
        ? "(The user sent the attached image with no message. Tell me what it shows, read out any text in it, explain what it means, and suggest what I could do with it.)"
        : "(no text)";
    parts.push({ type: "input_text", text: m.content.trim() ? m.content : defaultAsk });
    items.push({ type: "message", role: "user", content: parts });
  }
  return items;
}

function collectSources(response: any): ToolSource[] {
  const sources: ToolSource[] = [];
  for (const item of response?.output ?? []) {
    if (item?.type !== "message") continue;
    for (const part of item.content ?? []) {
      if (part?.type !== "output_text") continue;
      for (const ann of part.annotations ?? []) {
        if (ann?.type !== "url_citation" || !ann.url) continue;
        let url = String(ann.url);
        try {
          const parsed = new URL(url);
          parsed.searchParams.delete("utm_source");
          url = parsed.toString();
        } catch {
          // keep the link as given
        }
        sources.push({ url, title: String(ann.title || url) });
      }
    }
  }
  return sources;
}

const CODE_WORDS =
  /\b(code|coding|function|script|program|bug|debug|refactor|compile|compiler|syntax|exception|stack ?trace|traceback|algorithm|regex|api|endpoint|sql|query|database|schema|html|css|javascript|typescript|python|java|kotlin|swift|golang|rust|php|ruby|bash|shell|powershell|docker|kubernetes|git|npm|pip|react|vue|angular|svelte|next\.?js|node\.?js|django|flask|fastapi|express|tailwind|json|yaml|xml|class|component|library|framework|unit test|leetcode|big-?o|recursion|loop|array|variable|app|website|web page|webpage|game|calculator|bot|scraper|automation|c\+\+|c#)\b/i;

/** True when the latest request is clearly about programming, so Smith can bring its strongest model. */
function looksLikeCoding(messages: InputType["messages"]): boolean {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "user") return false;
  if (last.content.includes("```")) return true;
  const codeFile = (last.attachments ?? []).some(
    (a) => a.kind === "text" && /\.(js|jsx|ts|tsx|py|java|c|cpp|cs|go|rs|rb|php|swift|kt|html|css|sql|sh|json|ya?ml)$/i.test(a.name),
  );
  if (codeFile) return true;
  return CODE_WORDS.test(last.content);
}

const HARD_WORDS =
  /\b(solve|prove|proof|derive|calculate|compute|equation|integral|probability|puzzle|riddle|logic|paradox|optimi[sz]e|strategy|trade-?offs?|pros and cons|should i|what should|decide|decision|plan|step by step|analy[sz]e|diagnose|root cause|why does|why is|why do|compare|evaluate|budget|forecast|negotiat|dilemma|advice)\b/i;

/** True when the latest request looks like it needs real thinking, so Smith spends more reasoning on it. */
function looksLikeHardProblem(messages: InputType["messages"]): boolean {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "user") return false;
  if (last.content.length > 600) return true;
  if (/\d\s*[-+*/^=×÷]\s*\d/.test(last.content)) return true;
  return HARD_WORDS.test(last.content);
}

const TIMED_OUT = Symbol("timed-out");

/** Resolves with the promise's value, or TIMED_OUT if it does not settle in time. Never leaves a timer running. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), Math.max(0, ms));
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

import { getServerUserSession, AccountSuspendedError } from "../helpers/getServerUserSession";
import { getAppSettings } from "../helpers/appSettings";
import { countMessagesToday, getDailyLimitOverride, logMessage } from "../helpers/usageTracking";
import { logChatFailure } from "../helpers/aiRouter";
import { mathFacts } from "../helpers/mathCheck";

/** Smith answers with exactly this token when told not to reply; the app shows nothing for it. */
const NO_REPLY_RULE =
  '\n\nSilent replies: if the user clearly tells you not to reply, not to respond, to stay silent or to say nothing (for example "do not reply", "don\'t respond to this", "no reply needed"), output exactly [[NO_REPLY]] and nothing else. Never explain it, never say OK and never add any other text. If they only want something remembered, use the remember tool first and then output [[NO_REPLY]].';

/**
 * Reads whatever the model stream has left and then closes it. Leaving an upstream stream half-open
 * keeps the server function alive until its 15 minute limit, which is what made every reply bill for
 * 15 minutes. This must run before the response ends.
 */
async function closeUpstream(iterator: AsyncIterator<any> | null): Promise<void> {
  if (!iterator) return;
  const until = Date.now() + 1500;
  try {
    while (Date.now() < until) {
      const next = await withTimeout(iterator.next(), until - Date.now());
      if (next === TIMED_OUT || next.done) break;
    }
  } catch {
    // the stream is already broken: closing it below is all that is left
  }
  try {
    if (iterator.return) await withTimeout(iterator.return(), 1000);
  } catch {
    // ignore
  }
}

/** Caps how many replies one server instance writes at once, and frees the slot when a reply ends, drops or is cancelled. */
export async function handle(request: Request) {
  if (activeReplies >= MAX_ACTIVE_REPLIES) {
    return errorResponse("Smith is very busy right now. Please try again in a few seconds.", 503, "BUSY");
  }
  activeReplies += 1;
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      activeReplies = Math.max(0, activeReplies - 1);
    }
  };
  try {
    const res = await handleChat(request);
    if (!res.body) {
      release();
      return res;
    }
    const reader = res.body.getReader();
    const body = new ReadableStream<Uint8Array>({
      async pull(c) {
        try {
          const n = await reader.read();
          if (n.done) {
            release();
            c.close();
          } else {
            c.enqueue(n.value);
          }
        } catch (err) {
          release();
          c.error(err);
        }
      },
      cancel(reason) {
        release();
        return reader.cancel(reason);
      },
    });
    return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
  } catch (err) {
    release();
    throw err;
  }
}

async function handleChat(request: Request) {
  if (isRateLimited((request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")))) {
    return errorResponse("Smith is getting a lot of requests from you. Give it a minute and try again.", 429, "RATE_LIMITED");
  }

  let input: InputType;
  try {
    const json = superjson.parse(await request.text());
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? "Invalid request", 400);
    }
    input = parsed.data;
  } catch {
    return errorResponse("Invalid request body", 400);
  }

  if (input.messages[input.messages.length - 1].role !== "user") {
    return errorResponse("The last message must come from the user", 400);
  }

  // Only signed-in people can chat, and the owner's dashboard controls apply here too.
  let account: { id: number; role: "admin" | "user" };
  try {
    const { user } = await getServerUserSession(request);
    account = { id: user.id, role: user.role };
  } catch (err) {
    if (err instanceof AccountSuspendedError) return errorResponse(err.message, 403, "SUSPENDED");
    return errorResponse("Please sign in to chat with Smith.", 401, "AUTH_REQUIRED");
  }
  if (account.role !== "admin" && hit(`user:${account.id}`, RATE_LIMIT.user)) {
    return errorResponse("You're sending messages very quickly. Give Smith a few seconds and try again.", 429, "RATE_LIMITED");
  }
  // The settings and this person's usage are read together (not one after another) so the reply starts sooner.
  const [appSettings, personal, usedToday] = await Promise.all([
    getAppSettings(),
    account.role !== "admin" ? getDailyLimitOverride(account.id).catch(() => null) : Promise.resolve(null),
    account.role !== "admin" ? countMessagesToday(account.id).catch(() => 0) : Promise.resolve(0),
  ]);
  if (account.role !== "admin") {
    if (appSettings.maintenanceMode) {
      return errorResponse(appSettings.maintenanceMessage, 503, "MAINTENANCE");
    }
    const dailyLimit = personal ?? appSettings.dailyMessageLimit;
    if (dailyLimit > 0 && usedToday >= dailyLimit) {
      return errorResponse(
        `You've used your ${dailyLimit} messages for today. Your limit resets at midnight (UTC).`,
        429,
        "DAILY_LIMIT",
      );
    }
  }
  if (!appSettings.webSearchEnabled) input.webSearch = false;
  if (!appSettings.deepModeEnabled && input.mode === "deep") input.mode = "fast";
  if (!appSettings.codeModeEnabled && input.mode === "code") input.mode = "fast";

  // A voice call needs quick, short, spoken replies, so it always runs on the fast model.
  const voiceCall = input.quickAction === "voice";
  if (voiceCall) input.mode = "fast";

  // Fast mode quietly steps up to the strongest model for programming questions.
  // Maths, physics, chemistry, biology and exam questions get Smith's strongest model, maximum reasoning
  // and a Python sandbox to calculate and check every answer.
  const STEM_WORDS =
    /\b(maths?|mathematics|algebra|calculus|integra(?:l|te|tion)|derivatives?|differentiate|equations?|simultaneous|quadratic|polynomials?|matrix|matrices|vectors?|trigonometr\w*|logarithms?|probability|statistics|geometry|theorem|physics|velocity|acceleration|momentum|kinetic|circuits?|resistors?|resistance|voltage|ohm'?s?|refraction|thermodynamics|specific heat|newtons?|chemistry|chemical|molar|moles?|stoichiometry|titration|electrolysis|oxidation|redox|isotopes?|biology|genetics|photosynthesis|enzymes?|mitosis|meiosis|dna|waec|jamb|neco|gce|past questions?|exam questions?|solve|simplify|factori[sz]e|prove that|calculate|work out|evaluate|find the (?:value|area|volume|mass|speed|force|gradient|roots?)|ph of|balance (?:the|this))\b/i;
  const STRONG_CODING = /\b(python|javascript|typescript|java|c\+\+|html|css|sql|react|code|coding|program|script|bug|debug)\b/i;
  const lastUser = input.messages[input.messages.length - 1];
  const stemRequest =
    !!lastUser &&
    lastUser.role === "user" &&
    !lastUser.content.includes("```") &&
    !STRONG_CODING.test(lastUser.content) &&
    (STEM_WORDS.test(lastUser.content) ||
      /\d\s*[-+*/^=×÷]\s*[\d(x]/i.test(lastUser.content) ||
      /\bx\^?2\b|\bsqrt\b|√|∫|∑/i.test(lastUser.content));

  const codingRequest = !voiceCall && !stemRequest && looksLikeCoding(input.messages);
  const effectiveMode: "fast" | "deep" | "code" =
    input.mode === "fast" && codingRequest ? "code" : input.mode;
  // Code mode and STEM questions get the sandbox that runs Python; the automatic coding step-up stays quicker.
  const canRunCode = input.mode === "code" || (stemRequest && !voiceCall);
  // Photos get the stronger model even in Fast mode, so Smith reads them properly.
  const hasImages = input.messages.some((m) =>
    (m.attachments ?? []).some((a) => a.kind === "image" && !!a.dataUrl),
  );
  // PDFs get the stronger model too, with more thinking time, so long documents are read properly.
  const hasDocuments = input.messages.some((m) =>
    (m.attachments ?? []).some((a) => a.kind === "pdf" && !!a.dataUrl),
  );
  const hardProblem = stemRequest || looksLikeHardProblem(input.messages);
  const plan =
    voiceCall
      ? stemRequest
        ? { model: "gpt-6-sol", effort: "medium", maxTokens: 3000 }
        : { model: "gpt-6-luna", effort: "low", maxTokens: 450 }
      : effectiveMode === "code"
      ? { model: "gpt-6-sol", effort: canRunCode ? "high" : "medium", maxTokens: canRunCode ? 32000 : 24000 }
      : effectiveMode === "deep"
        ? { model: "gpt-6-sol", effort: hardProblem ? "high" : "medium", maxTokens: 16000 }
        : stemRequest
          ? { model: "gpt-6-sol", effort: "high", maxTokens: 28000 }
          : hasDocuments
          ? { model: "gpt-6-sol", effort: "medium", maxTokens: 20000 }
          : hasImages
          ? { model: "gpt-6-sol", effort: hardProblem ? "high" : "medium", maxTokens: 16000 }
          : { model: "gpt-6-luna", effort: hardProblem ? "medium" : "low", maxTokens: 16000 };

  const verifiedMaths = lastUser && lastUser.role === "user" ? mathFacts(lastUser.content) : "";
  const makeInstructions = (runCode: boolean) => buildSmithInstructions({
    profile: input.profile,
    clientTime: input.clientTime,
    webSearch: input.webSearch,
    canRunCode: runCode,
    coding: effectiveMode === "code" || codingRequest,
    hasImages,
    hasDocuments,
    voiceCall,
  }) +
    NO_REPLY_RULE +
    (verifiedMaths
      ? `\n\n## Computer-checked result for this question\nSmith's exact maths engine already worked out the following. Treat it as the true answer: show clear step-by-step working that arrives at it, and if your own working disagrees, find your mistake instead of changing the answer.\n${verifiedMaths}\nThe engine only solved the part it understood; if the question asks for more (a word problem, a graph, a proof), do the rest carefully yourself.`
      : "") +
    (stemRequest && !voiceCall
      ? "\n\n## STEM mode: maths, physics, chemistry, biology and exam problems\nYou are an expert teacher and examiner. Accuracy matters more than speed here.\n- Identify the subject, the topic and the exact question. List what is given (with units) and what is asked. Say which formula, law or method you will use and why.\n- Work step by step and show every line of working. Never skip algebra or unit conversions.\n- NEVER do non-trivial arithmetic, algebra, calculus, statistics or unit conversion in your head. Use your Python tool to calculate and to check (sympy, numpy and scipy if available, otherwise plain Python with fractions and decimal). Run it, read the real output, and base your answer on it.\n- Verify before answering: substitute the answer back, solve a second way, or sanity-check size, sign, units, dimensions, significant figures and limiting cases. If the check fails, find the error and fix it. If the tool result disagrees with your reasoning, re-check your setup and trust the computation.\n- Physics: sketch the situation in words, choose a sign convention, use SI units, apply the right principle (Newton's laws, energy or momentum conservation, circuit laws, wave relations), and keep units through every step.\n- Chemistry: balance equations and check atoms and charge, use correct molar masses, show mole calculations, state conditions and observations, and name compounds correctly.\n- Biology and other subjects: be accurate and exam-ready, define key terms, and answer in mark-scheme style points.\n- Maths method: for equations isolate the unknown with the same operation on both sides, then SUBSTITUTE the answer back into the original equation and show that both sides match. Quadratics: try factorising first, otherwise use the formula and state the discriminant. Simultaneous equations: say whether you use elimination or substitution and check in both equations. Calculus: name the rule (power, product, chain, quotient, by parts, substitution), differentiate your integral to check it, and never forget +C or the limits. Word problems: define the variables in a sentence first, write the equation, then solve. Fractions, surds and indices: simplify fully and give an exact value plus a decimal. Proofs: state what is given and what to show, justify every line, and finish with the conclusion. Common slips to avoid: sign errors when expanding brackets, dividing only part of an expression, losing a root when dividing by a variable, and forgetting to reject answers that do not fit the question.\n- Multiple choice (WAEC, JAMB, NECO, SAT and similar): solve it fully first, then match the option, and say briefly why the others are wrong.\n- If data is missing or the question is ambiguous, state your assumption clearly and continue. Never guess a number you can calculate.\n- End with a clear final line such as 'Answer: ...' with units, then one short 'Key idea' line that helps the student remember the method. Write maths in plain text or Unicode, not LaTeX."
      : "") +
    (voiceCall
      ? ""
      : "\n\nFollow-up suggestions: when it would help the person keep going (not after greetings, one-word answers, or when you just asked them a question), end your reply with one final line in exactly this form: [[FOLLOWUPS: first question | second question | third question]]. Give 3 short follow-up questions or requests (under 9 words each) written from the user's point of view, in the language they use. Never mention or explain this line and never write anything after it.") +
    (appSettings.systemAddendum.trim()
      ? `\n\nStanding instructions from Smith's owner (apply them in every chat):\n${appSettings.systemAddendum.trim()}`
      : "");

  const instructions = makeInstructions(canRunCode);

  // Smart router: picks the best available FREE provider and model for this task (Gemini, Groq, OpenRouter,
  // SambaNova, Cloudflare, Cohere, NVIDIA), and falls back automatically.
  // On a call, a spoken maths or science question gets a stronger model than small talk does (the spoken-style
  // rules still apply); everything else stays on the quick voice models.
  const task: Task = voiceCall
    ? stemRequest
      ? "stem"
      : "voice"
    : hasImages
      ? "vision"
      : hasDocuments
        ? "documents"
        : stemRequest
          ? "stem"
          : effectiveMode === "code" || codingRequest
            ? "code"
            : effectiveMode === "deep" || hardProblem
              ? "reasoning"
              : "general";
  const PY_SENTENCE =
    "Use your Python tool to calculate and to check (sympy, numpy and scipy if available, otherwise plain Python with fractions and decimal). Run it, read the real output, and base your answer on it.";
  const NO_PY_SENTENCE =
    "Calculate very carefully, one small step at a time, writing every intermediate result, and re-compute each number a second way to double-check it.";
  const cacheKey = cacheKeyFor(input as any, task);
  if (cacheKey) {
    const hit = await getCached(cacheKey);
    if (hit) {
      const sent = input.messages[input.messages.length - 1];
      await logMessage(account.id, effectiveMode, null, { images: 0, searched: false, action: "cache" });
      void sent;
      return cachedResponse(hit);
    }
  }
  // Photos from the newest message that has any, so "make this brighter" can be done on the picture just sent.
  const userImages: string[] = [];
  for (let i = input.messages.length - 1; i >= 0 && userImages.length === 0; i--) {
    for (const a of input.messages[i].attachments ?? []) {
      if (a.kind === "image" && a.dataUrl && /^data:image\/(png|jpe?g|webp);base64,/.test(a.dataUrl) && userImages.length < 2) userImages.push(a.dataUrl);
    }
  }
  const routed = await routeReply({
    userId: account.id,
    userImages,
    task,
    instructions: (runCode) => (runCode ? makeInstructions(true) : makeInstructions(false).replace(PY_SENTENCE, NO_PY_SENTENCE)),
    messages: input.messages.slice(-(voiceCall ? Math.min(14, appSettings.chatHistoryLimit) : appSettings.chatHistoryLimit)) as any,
    geminiKind: voiceCall
      ? stemRequest
        ? "hard"
        : "voice"
      : stemRequest
        ? "stem"
        : effectiveMode === "deep" || effectiveMode === "code"
          ? "deep"
          : hardProblem || hasDocuments || hasImages
            ? "hard"
            : "fast",
    webSearch: input.webSearch,
    canRunCode,
    maxTokens: plan.maxTokens,
  });
  const geminiTried = routed.tried;
  if (routed.response) {
    const sent = input.messages[input.messages.length - 1];
    // Logged in the background: the reply must not wait for a bookkeeping write.
    void logMessage(account.id, effectiveMode, null, {
      images: (sent.attachments ?? []).filter((a) => a.kind === "image").length,
      searched: input.webSearch,
      action: input.quickAction ?? null,
    });
    return cacheKey ? captureForCache(routed.response, cacheKey) : routed.response;
  }

  // Every free provider was tried (or none is connected). There is no paid fallback.
  logChatFailure(account.id, task, geminiTried);
  return errorResponse(
    geminiTried
      ? "Smith is very busy right now and needs a short rest. Please try again in a minute."
      : "Smith is resting for the moment. Please try again later.",
    503,
    "OUT_OF_CREDITS",
  );
}
