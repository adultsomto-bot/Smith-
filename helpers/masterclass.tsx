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
  const k = ["GEMINI_API_KEY", ...[2, 3, 4, 5, 6].map((n) => `GEMINI_API_KEY_${n}`)].map((n) => (getEnv(n) ?? "").trim()).filter(Boolean);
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

const notesLine = (notes?: string) =>
  notes && notes.trim().length > 20
    ? `\n\nTHE STUDENT'S OWN CLASS NOTES (from their lecturer, treat as the syllabus): """${notes.trim().slice(0, 6000)}"""\nTeach what these notes cover, in the lecturer's order and with the lecturer's terms, but explain them far more clearly than the notes do, fill the gaps, and gently correct anything that looks wrong.`
    : "";

export async function makeOutline(topic: string, level: Level, language: string, depth: "quick" | "full", notes?: string): Promise<Outline> {
  const n = depth === "quick" ? "4 to 5" : "7 to 10";
  const text = await ask(
    `You are Smith, a brilliant teacher who can teach any subject. You design clear courses that build from the basics to mastery.`,
    `Design a course on: "${topic}" for ${LEVEL_TEXT[level]}.${langLine(language)}\nReturn JSON: {"title": short course name, "summary": one sentence on what the learner will be able to do at the end, "lessons": [${n} items, each {"title": lesson title, "goal": one sentence: what the learner will understand or be able to do}]}. Lesson 1 MUST be the foundation: "What is …?", defining the topic itself from scratch with its meaning, an everyday example and its parts. Never start with a specific detail, formula or application. Then order the lessons so each builds on the last. If the topic is vague or very broad, pick the most useful, standard scope. Do not include a final exam lesson.${notesLine(notes)}`,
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

export async function makeLesson(topic: string, level: Level, language: string, outline: string[], index: number, notes?: string): Promise<{ markdown: string; figs: Figure[] }> {
  const title = outline[index] ?? `Lesson ${index + 1}`;
  const list = outline.map((t, i) => `${i + 1}. ${t}${i === index ? "  <- THIS LESSON" : ""}`).join("\n");
  const text = await ask(
    `You are Smith, a brilliant, patient teacher. You teach extensively and clearly, like the best tutor the student ever had. ${RULES}`,
    `Course: "${topic}" for ${LEVEL_TEXT[level]}.${langLine(language)}\nFull outline:\n${list}\n\nTeach lesson ${index + 1}: "${title}" in full depth. Write it in this order, with these headings:\n## What is it?\n(START HERE. Name the main concept of this lesson and define it properly in one clear sentence, then explain that definition in plain words, as if the learner has never heard the term. Give a simple everyday analogy, then list its parts or key features. Never use a term before you have explained it. Do this even if the lesson is not the first one, because a learner may open any lesson first.)\n## Why this matters\n(2-3 sentences, a real-world hook)\n## Step by step\n(the full explanation, building up from basics; define every other term the first time it appears; use small numbered steps)\n## Worked examples\n(2 to 3 fully worked examples from easy to harder, every step shown with numbers and units where relevant)\n## Common mistakes\n(3 to 5 traps students fall into and how to avoid them)\n## Remember this\n(a short recap list plus one memory trick)\n## Try it yourself\n(4 practice questions of rising difficulty, then "Answers:" with short worked answers)\n\n${index === 0 ? "This is the very first lesson: assume the learner knows nothing about the topic." : "Give a two-line reminder of the earlier lessons it depends on, but still define this lesson's own main concept fully."} Do not skip ahead to later lessons.${notesLine(notes)}\n\nPICTURES: wherever a real photo or diagram would help the learner see the thing (a sensor, a part, an organ, an apparatus, a circuit symbol, a graph shape, a map, a structure), put a line by itself right after the paragraph it belongs to, in exactly this form: [[IMAGE: search term | one sentence saying what to notice in the picture]]. The search term is 2 to 5 plain English words naming ONE specific, concrete thing together with its subject, exactly as it would appear in a Wikipedia file name, for example "ultrasonic distance sensor HC-SR04", "human heart anatomy" or "thermocouple temperature sensor". Never use a generic term like "block diagram", "example", "system" or "concept" on its own, because the picture would not match. If you cannot name a specific real thing, do not add a picture. Use 2 to 4 pictures in the lesson, each for a different thing, spread across different sections. Skip pictures for purely abstract points. Never invent a URL. Be thorough: aim for roughly 900 to 1400 words.`,
    { tokens: 7000, timeout: 90_000 },
  );
  const out = await attachFigures(cleanMath(text));
  return out;
}

const MODE_TEXT: Record<string, string> = {
  simpler: "Explain it again in the simplest possible way, as if to a 12-year-old: short sentences, everyday words, no jargon without an immediate plain-words meaning. Start with the one-sentence big idea.",
  analogy: "Explain it again using 2 vivid real-life analogies from everyday Nigerian student life (market, generator, NEPA light, okada, school, food). For each, map every part of the analogy to the real concept, and say where the analogy breaks down.",
  examples: "Give 4 NEW fully worked examples, from very easy to exam-hard, different from the ones in the lesson. Show every step, with numbers and units, and say what to notice in each.",
  exam: "Show how this topic is asked in exams (WAEC/JAMB/university). Give the usual question types, a model answer for each with marks-earning steps, and the traps examiners set.",
  steps: "Re-teach it extremely slowly: break it into the smallest possible numbered steps, one idea per step, with a tiny example after each step and a one-line check question.",
};

export async function explainLesson(topic: string, level: Level, language: string, lessonTitle: string, lesson: string, mode: string): Promise<{ markdown: string }> {
  const text = await ask(
    `You are Smith, a patient teacher. The student read a lesson but did not fully understand it. ${RULES}`,
    `Course: "${topic}" for ${LEVEL_TEXT[level]}.${langLine(language)}\nLesson: "${lessonTitle}".\nThe lesson they read:\n"""${lesson.slice(0, 9000)}"""\n\n${MODE_TEXT[mode] ?? MODE_TEXT.simpler}\nDo not repeat the lesson. Finish with one short question to check they got it, then the answer. Keep it under 700 words.`,
    { tokens: 3500, timeout: 60_000 },
  );
  return { markdown: cleanMath(text) };
}

export async function answerQuestion(topic: string, level: Level, language: string, lessonTitle: string, lesson: string, question: string): Promise<{ markdown: string }> {
  const text = await ask(
    `You are Smith, a patient, honest tutor answering a student's question about the lesson they are reading. ${RULES} If the question is not related to the topic, say so kindly and answer briefly anyway. If you are not sure, say so rather than guessing.`,
    `Course: "${topic}" for ${LEVEL_TEXT[level]}.${langLine(language)}\nLesson: "${lessonTitle}".\nLesson text:\n"""${lesson.slice(0, 9000)}"""\n\nStudent's question: ${question}\n\nAnswer it directly first, then explain why, with a small example if it helps. Be clear and under 450 words.`,
    { tokens: 2500, timeout: 50_000 },
  );
  return { markdown: cleanMath(text) };
}

export type QuizQ = { q: string; options: string[]; answer: number; why: string };
export function cleanQuiz(raw: unknown, max = 6): QuizQ[] {
  const arr = Array.isArray((raw as any)?.questions) ? (raw as any).questions : Array.isArray(raw) ? (raw as any[]) : [];
  return arr
    .map((x: any) => ({ q: clip(x?.q, 300), options: (Array.isArray(x?.options) ? x.options : []).map((o: unknown) => clip(o, 160)).filter(Boolean).slice(0, 4), answer: Number(x?.answer), why: clip(x?.why, 400), ...(Number.isInteger(Number(x?.lesson)) && Number(x?.lesson) >= 1 && Number(x?.lesson) <= 12 ? { lesson: Number(x.lesson) } : {}) }))
    .filter((x: QuizQ) => x.q && x.options.length === 4 && Number.isInteger(x.answer) && x.answer >= 0 && x.answer < 4)
    .slice(0, max);
}

export async function makeQuiz(topic: string, level: Level, language: string, lessonTitle: string, lesson: string, weak?: string): Promise<{ questions: QuizQ[] }> {
  const text = await ask(
    `You are Smith, an exam-setter who writes fair, clear multiple-choice questions that test real understanding, not memorising words. ${RULES}`,
    `Course: "${topic}" for ${LEVEL_TEXT[level]}.${langLine(language)}\nLesson: "${lessonTitle}".\nLesson text:\n"""${lesson.slice(0, 9000)}"""\n${weak ? `The student previously got these wrong, so include questions on them: ${weak}\n` : ""}\nWrite 5 multiple-choice questions on this lesson, easy to hard, mixing definitions, understanding and one calculation or application where the topic allows. Exactly 4 options each, only one correct, plausible wrong options based on common mistakes, and vary the position of the correct one. Return JSON: {"questions":[{"q":"...","options":["...","...","...","..."],"answer":0-3 index of the correct option,"why":"one or two sentences explaining why it is correct and what the common wrong choice gets wrong"}]}. Re-check that every marked answer is really correct.`,
    { json: true, tokens: 3500, timeout: 50_000 },
  );
  let parsed: unknown;
  try { parsed = JSON.parse(text.replace(/^```(?:json)?|```$/g, "").trim()); } catch { throw new ClassError("Smith couldn't write the quiz. Try again."); }
  const questions = cleanQuiz(parsed);
  if (questions.length < 3) throw new ClassError("Smith couldn't write the quiz. Try again.");
  return { questions };
}

const lessonDigest = (lessons: { title: string; text: string }[]) => lessons.map((l, i) => `LESSON ${i + 1}: ${l.title}\n${l.text}`).join("\n\n");

export async function makeRevision(topic: string, level: Level, language: string, lessons: { title: string; text: string }[]): Promise<{ markdown: string }> {
  const text = await ask(
    `You are Smith, a teacher who writes the one-page revision sheet students photograph the night before an exam. ${RULES}`,
    `Course: "${topic}" for ${LEVEL_TEXT[level]}.${langLine(language)}\nThe lessons taught:\n"""${lessonDigest(lessons).slice(0, 20000)}"""\n\nWrite a revision sheet: a heading per lesson, under each the key definitions, the formulas or rules (written as plain text), the 3 to 5 facts most likely to be examined, and one common mistake. Then a final section "Quick self-test" with 5 short questions and their answers. Be compact: bullets, no long paragraphs, under 900 words total.`,
    { tokens: 5000, timeout: 70_000 },
  );
  return { markdown: cleanMath(text) };
}

export async function makeExam(topic: string, level: Level, language: string, lessons: { title: string; text: string }[], weak?: string): Promise<{ questions: QuizQ[] }> {
  const n = Math.min(15, Math.max(8, lessons.length * 2));
  const text = await ask(
    `You are Smith, an examiner who writes fair, clear multiple-choice exam questions that test understanding, not memorised words. ${RULES}`,
    `Course: "${topic}" for ${LEVEL_TEXT[level]}.${langLine(language)}\nThe lessons taught:\n"""${lessonDigest(lessons).slice(0, 20000)}"""\n${weak ? `The student previously got these wrong, so include questions on them: ${weak}\n` : ""}\nWrite ${n} multiple-choice questions that cover ALL the lessons evenly, easy to hard, mixing definitions, understanding, and calculations or applications where the topic allows. Exactly 4 options each, only one correct, plausible wrong options based on common mistakes, and vary the position of the correct one. Return JSON: {"questions":[{"q":"...","options":["...","...","...","..."],"answer":0-3 index of the correct option,"why":"one or two sentences on why it is correct","lesson":the LESSON number (1, 2, 3…) the question is mainly about}]}. Re-check that every marked answer is really correct.`,
    { json: true, tokens: 7000, timeout: 70_000 },
  );
  let parsed: unknown;
  try { parsed = JSON.parse(text.replace(/^```(?:json)?|```$/g, "").trim()); } catch { throw new ClassError("Smith couldn't write the exam. Try again."); }
  const questions = cleanQuiz(parsed, 15);
  if (questions.length < 5) throw new ClassError("Smith couldn't write the exam. Try again.");
  return { questions };
}
