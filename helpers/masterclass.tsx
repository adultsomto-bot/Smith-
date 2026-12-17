// Masterclass: Smith builds a course outline for any topic, then teaches one lesson at a time in depth.
import { getEnv } from "./env";
import { cleanMath } from "./mathText";
import { attachFigures, type Figure } from "./lessonImages";

export class ClassError extends Error {}
export type Level = "beginner" | "school" | "university" | "advanced";
export type Outline = { title: string; summary: string; lessons: { title: string; goal: string }[] };

const API = "https://generativelanguage.googleapis.com/v1beta/models";
const MODELS = ["gemini-3-flash-preview", "gemini-flash-lite-latest", "gemini-3.1-flash-lite"];
const LEVEL_TEXT: Record<Level, string> = {
  beginner: "a complete beginner with no background: plain words, everyday analogies, define every term",
  school: "a secondary-school / JAMB / WAEC level student: clear, step by step, exam-minded",
  university: "a university undergraduate: rigorous but readable, with derivations and standard methods",
  advanced: "an advanced student or practitioner: deep, precise, covering subtle points and edge cases",
};
const RULES = `Never use LaTeX or dollar signs. Write maths in plain text and Unicode (x², √2, ×, ÷, ≈, π, Δ, subscripts like m₁). Put each key equation on its own line. Use short Markdown headings and lists. Be accurate: re-check every calculation and fact before writing it. If the topic is a school subject, use correct standard terms and, where it matters, Nigerian exam style (WAEC/JAMB/university).`;

function keys() {
  const k = ["GEMINI_API_KEY", "GEMINI_API_KEY_2", "GEMINI_API_KEY_3"].map((n) => (getEnv(n) ?? "").trim()).filter(Boolean);
  if (k.length === 0) throw new ClassError("Teach Me needs the Gemini key, which is not set. Tell the Smith admin.");
  return k;
}

export async function ask(system: string, prompt: string, opts: { json?: boolean; tokens: number; timeout: number }): Promise<string> {
  for (const model of MODELS) {
    for (const key of keys()) {
      try {
        const res = await fetch(`${API}/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          signal: AbortSignal.timeout(opts.timeout),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { maxOutputTokens: opts.tokens, temperature: 0.5, ...(opts.json ? { responseMimeType: "application/json" } : {}) },
          }),
        });
        if (!res.ok) { console.error(`teachme ${model} answered ${res.status}`); continue; }
        const data: any = await res.json();
        const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("").trim();
        if (text) return text;
      } catch (err) {
        console.error(`teachme ${model} failed`, err);
      }
    }
  }
  throw new ClassError("Smith is busy right now. Please try again in a minute.");
}

const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const langLine = (language: string) => (language && language !== "auto" ? ` Teach in ${language} (keep technical terms in their usual form, with the English term in brackets when helpful).` : "");

export function cleanOutline(raw: unknown, topic: string): Outline {
  const o = (raw ?? {}) as any;
  const lessons = (Array.isArray(o.lessons) ? o.lessons : [])
    .map((l: any) => ({ title: clip(l?.title, 90), goal: clip(l?.goal, 200) }))
    .filter((l: { title: string }) => l.title)
    .slice(0, 12);
  return { title: clip(o.title, 80) || topic.slice(0, 80), summary: clip(o.summary, 300), lessons };
}

export async function makeOutline(topic: string, level: Level, language: string, depth: "quick" | "full"): Promise<Outline> {
  const n = depth === "quick" ? "4 to 5" : "7 to 10";
  const text = await ask(
    `You are Smith, a brilliant teacher who can teach any subject. You design clear courses that build from the basics to mastery.`,
    `Design a course on: "${topic}" for ${LEVEL_TEXT[level]}.${langLine(language)}\nReturn JSON: {"title": short course name, "summary": one sentence on what the learner will be able to do at the end, "lessons": [${n} items, each {"title": lesson title, "goal": one sentence: what the learner will understand or be able to do}]}. Lesson 1 MUST be the foundation: "What is …?", defining the topic itself from scratch with its meaning, an everyday example and its parts. Never start with a specific detail, formula or application. Then order the lessons so each builds on the last. If the topic is vague or very broad, pick the most useful, standard scope. Do not include a final exam lesson.`,
    { json: true, tokens: 2500, timeout: 40_000 },
  );
  let parsed: unknown;
  try { parsed = JSON.parse(text.replace(/^```(?:json)?|```$/g, "").trim()); } catch { throw new ClassError("Smith couldn't plan that course. Try wording the topic differently."); }
  const out = cleanOutline(parsed, topic);
  // Whatever the AI planned, the first lesson must teach what the thing actually is.
  if (!/\b(what|intro|introduction|meaning|overview|basics|concept|definition|fundamentals|foundations?)\b/i.test(out.lessons[0]?.title ?? "")) {
    out.lessons.unshift({ title: `What is ${topic.replace(/^(what is|what are|teach me|explain)\s+/i, "").slice(0, 70)}? The core idea`, goal: "Understand exactly what it means, with everyday examples, before anything else." });
    out.lessons = out.lessons.slice(0, 12);
  }
  if (out.lessons.length < 3) throw new ClassError("Smith couldn't plan that course. Try wording the topic differently.");
  return out;
}

export async function makeLesson(topic: string, level: Level, language: string, outline: string[], index: number): Promise<{ markdown: string; figs: Figure[] }> {
  const title = outline[index] ?? `Lesson ${index + 1}`;
  const list = outline.map((t, i) => `${i + 1}. ${t}${i === index ? "  <- THIS LESSON" : ""}`).join("\n");
  const text = await ask(
    `You are Smith, a brilliant, patient teacher. You teach extensively and clearly, like the best tutor the student ever had. ${RULES}`,
    `Course: "${topic}" for ${LEVEL_TEXT[level]}.${langLine(language)}\nFull outline:\n${list}\n\nTeach lesson ${index + 1}: "${title}" in full depth. Write it in this order, with these headings:\n## What is it?\n(START HERE. Name the main concept of this lesson and define it properly in one clear sentence, then explain that definition in plain words, as if the learner has never heard the term. Give a simple everyday analogy, then list its parts or key features. Never use a term before you have explained it. Do this even if the lesson is not the first one, because a learner may open any lesson first.)\n## Why this matters\n(2-3 sentences, a real-world hook)\n## Step by step\n(the full explanation, building up from basics; define every other term the first time it appears; use small numbered steps)\n## Worked examples\n(2 to 3 fully worked examples from easy to harder, every step shown with numbers and units where relevant)\n## Common mistakes\n(3 to 5 traps students fall into and how to avoid them)\n## Remember this\n(a short recap list plus one memory trick)\n## Try it yourself\n(4 practice questions of rising difficulty, then "Answers:" with short worked answers)\n\n${index === 0 ? "This is the very first lesson: assume the learner knows nothing about the topic." : "Give a two-line reminder of the earlier lessons it depends on, but still define this lesson's own main concept fully."} Do not skip ahead to later lessons.\n\nPICTURES: wherever a real photo or diagram would help the learner see the thing (a sensor, a part, an organ, an apparatus, a circuit symbol, a graph shape, a map, a structure), put a line by itself right after the paragraph it belongs to, in exactly this form: [[IMAGE: search term | one sentence saying what to notice in the picture]]. The search term is 2 to 5 plain English words naming ONE specific, concrete thing together with its subject, exactly as it would appear in a Wikipedia file name, for example "ultrasonic distance sensor HC-SR04", "human heart anatomy" or "thermocouple temperature sensor". Never use a generic term like "block diagram", "example", "system" or "concept" on its own, because the picture would not match. If you cannot name a specific real thing, do not add a picture. Use 2 to 4 pictures in the lesson, each for a different thing, spread across different sections. Skip pictures for purely abstract points. Never invent a URL. Be thorough: aim for roughly 900 to 1400 words.`,
    { tokens: 7000, timeout: 90_000 },
  );
  const out = await attachFigures(cleanMath(text));
  return out;
}
