import { cleanMath } from "./mathText";
// Turns the person's PDFs or notes into a set of multiple-choice questions with worked solutions (Gemini, free key).
import { getEnv } from "./env";
import type { StudyQuestion } from "../endpoints/study_POST.schema";

const API = "https://generativelanguage.googleapis.com/v1beta/models";
const MODELS = ["gemini-3-flash-preview", "gemini-flash-lite-latest"];

export class StudyError extends Error {}

const SYSTEM = `You build exam practice for a student. You are given study material: either NOTES (explanations, textbook pages, slides) or a PAST QUESTION paper (a list of exam questions, maybe with answers).

Decide which it is and put it in "kind": "notes" or "past".

If NOTES: write fresh multiple-choice questions that test understanding of what the notes actually say (facts, definitions, reasoning, calculations, application). Make this a HARD exam: about 70% of the questions must be difficult, targeting the hardest, most detailed and most easily confused parts of the material (exceptions, multi-step calculations, comparisons, edge cases, application to new situations, small details that students usually miss), and the rest medium. No trivial recall questions. Cover EVERYTHING in the material, not just the start: every section, table, diagram, formula and worked example (read text in photos and diagrams carefully). Only use facts supported by the material or by well-established textbook knowledge; never invent facts. Wrong options must be the mistakes a clever student would actually make.
If PAST: use the paper's own questions. Keep each question's wording and its own options (fix obvious scan or typing errors). If a question is theory or has no options, turn it into a multiple-choice question with one correct answer and three believable wrong ones. If the paper has fewer questions than requested, add new questions of the same style on the same topics to reach the number.

Rules for every question:
- Exactly 4 options, exactly one correct. Wrong options must be believable, not silly. Never write "all of the above" or "none of the above". Do not put letters like "A." in the option text.
- "answer" is the index (0 to 3) of the correct option. Vary the position of the correct answer.
- "explanation" is the worked solution: for calculations show each step with the numbers and units and the formula used; for theory say why the answer is right and, briefly, why the most tempting wrong option is wrong. Keep it clear and short (2 to 6 sentences or steps).
- "topic" is a 1 to 3 word label for the topic.
- Write in English. Use plain text; write maths with simple characters (x^2, sqrt(), /). No markdown.
- Work every calculation twice before writing the answer key. A wrong answer key hurts the student, so write only questions you are certain about; skip any you are not sure of.`;

const schemaFor = {
  type: "OBJECT",
  properties: {
    kind: { type: "STRING", enum: ["notes", "past"] },
    title: { type: "STRING" },
    questions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          q: { type: "STRING" },
          options: { type: "ARRAY", items: { type: "STRING" } },
          answer: { type: "INTEGER" },
          explanation: { type: "STRING" },
          topic: { type: "STRING" },
        },
        required: ["q", "options", "answer", "explanation", "topic"],
      },
    },
  },
  required: ["kind", "title", "questions"],
};

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

async function callOnce(keys: string[], parts: Part[], instruction: string): Promise<{ kind: "notes" | "past"; title: string; questions: StudyQuestion[] }> {
  let lastErr = "";
  for (const model of MODELS) {
    for (const key of keys) {
      try {
        const res = await fetch(`${API}/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          signal: AbortSignal.timeout(90_000),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM }] },
            contents: [{ role: "user", parts: [...parts, { text: instruction }] }],
            generationConfig: { responseMimeType: "application/json", responseSchema: schemaFor, maxOutputTokens: 16000, temperature: 0.6 },
          }),
        });
        if (!res.ok) {
          lastErr = `status ${res.status}`;
          console.error(`study gen ${model} answered ${res.status}`);
          if (res.status === 429 || res.status >= 500 || res.status === 404 || res.status === 400) continue;
          continue;
        }
        const data: any = await res.json();
        const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
        const parsed = JSON.parse(text);
        const questions = cleanQuestions(parsed?.questions);
        if (questions.length >= 5) return { kind: parsed.kind === "past" ? "past" : "notes", title: String(parsed.title ?? "").slice(0, 80), questions };
        lastErr = "too few questions";
      } catch (err) {
        lastErr = err instanceof Error ? err.message : "failed";
        console.error(`study gen ${model} failed`, err);
      }
    }
  }
  throw new StudyError(`Smith could not write the questions right now (${lastErr}). Please try again in a moment.`);
}

export function cleanQuestions(raw: unknown): StudyQuestion[] {
  if (!Array.isArray(raw)) return [];
  const out: StudyQuestion[] = [];
  for (const r of raw as any[]) {
    const q = typeof r?.q === "string" ? r.q.trim() : "";
    const options = Array.isArray(r?.options) ? r.options.map((o: unknown) => String(o ?? "").trim().replace(/^[A-Da-d][.)]\s+/, "")) : [];
    const answer = Number(r?.answer);
    if (!q || options.length !== 4 || options.some((o: string) => !o) || new Set(options.map((o: string) => o.toLowerCase())).size < 4) continue;
    if (!Number.isInteger(answer) || answer < 0 || answer > 3) continue;
    out.push({ q: cleanMath(q).slice(0, 900), options: options.map((o: string) => cleanMath(o).slice(0, 300)), answer, explanation: cleanMath(String(r?.explanation ?? "")).trim().slice(0, 1400) || "No worked solution was given.", topic: String(r?.topic ?? "").trim().slice(0, 40) || "General" });
  }
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const LEVEL_NOTE: Record<string, string> = {
  normal: " Difficulty: moderate. A mix of medium and some hard questions.",
  hard: "",
  brutal: " Difficulty: BRUTAL. Almost every question must be hard: multi-step, with tricky near-correct options, testing the most detailed and easily confused parts. Nothing a student can guess from the wording.",
};

export async function makeStudySet(files: { name: string; dataUrl: string; role?: "auto" | "notes" | "past" }[], notes: string | undefined, focus: string | undefined, count: number, difficulty: string = "hard", language: string = "auto") {
  const keys = ["GEMINI_API_KEY", ...[2, 3, 4, 5, 6].map((n) => `GEMINI_API_KEY_${n}`)].map((k) => (getEnv(k) ?? "").trim()).filter(Boolean);
  if (keys.length === 0) throw new StudyError("Study mode needs the Gemini key, which is not set. Tell the Smith admin.");

  const parts: Part[] = [];
  for (const f of files) {
    const m = /^data:(application\/pdf);base64,(.+)$/.exec(f.dataUrl);
    if (!m) throw new StudyError(`"${f.name}" is not a PDF. Drop PDF files here.`);
    const tag = f.role === "past" ? " (PAST QUESTION PAPER)" : f.role === "notes" ? " (STUDY NOTES)" : "";
    parts.push({ text: `File: ${f.name}${tag}` }, { inlineData: { mimeType: m[1], data: m[2] } });
  }
  if (notes?.trim()) parts.push({ text: `Pasted notes:\n${notes.trim()}` });
  if (parts.length === 0) throw new StudyError("Add a PDF or paste some notes first.");

  // Past questions AND notes together: blend them into one set.
  const stripPast = (notes ?? "").replace(/File: [^\n]*\(PAST QUESTION PAPER\)[\s\S]*?(?=\nFile: |$)/g, "").trim();
  const hasPast = files.some((f) => f.role === "past") || /\(PAST QUESTION PAPER\)/.test(notes ?? "");
  const hasNotes = files.some((f) => f.role === "notes") || stripPast.length > 0;
  const combine = hasPast && hasNotes
    ? ` COMBINE the material: the file(s) marked PAST QUESTION PAPER show what the exam asks and how; the file(s) marked STUDY NOTES (and any pasted notes) hold what the student studies. About 40% of the questions must be the past paper's own questions (keep their wording and options). The rest are NEW questions written from the notes, in the same style, format and difficulty as the past paper, giving the most weight to topics the past paper asks about again and again. Where a past question's answer is explained in the notes, make the explanation match the notes. Set "kind" to "notes".`
    : "";

  const want = count + (count >= 20 ? 9 : 5); // a few spare, because any question the checker disagrees with is dropped
  const first = Math.ceil(want / 2);
  const second = want - first;
  const steer = combine + (focus?.trim() ? ` The student asked: "${focus.trim().replace(/"/g, "'")}".` : "") + (LEVEL_NOTE[difficulty] ?? "") + (language && language !== "auto" ? ` Write every question, option and explanation in ${language} (keep technical terms and formulas in their usual form). If a term has no common ${language} word, use the English term.` : " Write in the same language as the material.");
  const [a, b] = await Promise.all([
    callOnce(keys, parts, `Write ${first} questions from the FIRST half of the material (for a past paper: the first half of its questions).${steer}`),
    callOnce(keys, parts, `Write ${second} questions from the SECOND half of the material (for a past paper: the second half of its questions).${steer} Do not repeat questions the first half would obviously cover.`).catch(() => null),
  ]);
  const seen = new Set<string>();
  const questions: StudyQuestion[] = [];
  for (const q of [...a.questions, ...(b?.questions ?? [])]) {
    const k = norm(q.q).slice(0, 80);
    if (seen.has(k)) continue;
    seen.add(k);
    questions.push(q);
  }
  const checked = await verify(keys, parts, questions);
  const final = checked.length >= Math.min(count, 20) ? checked : questions;
  return { kind: a.kind, title: a.title || b?.title || "Practice set", questions: final.slice(0, count) };
}


/** Second opinion: a fresh call solves every question without seeing the answer key; questions where it disagrees are dropped. */
async function verify(keys: string[], parts: Part[], qs: StudyQuestion[]): Promise<StudyQuestion[]> {
  const schema = { type: "OBJECT", properties: { picks: { type: "ARRAY", items: { type: "OBJECT", properties: { n: { type: "INTEGER" }, pick: { type: "INTEGER" } }, required: ["n", "pick"] } } }, required: ["picks"] };
  const list = qs.map((q, i) => `#${i}: ${q.q}\n${q.options.map((o, j) => `${j}) ${o}`).join("\n")}`).join("\n\n");
  const instruction = `Solve each question below yourself, carefully, using the material and standard textbook knowledge. For calculations, compute step by step. For each question return n (its number) and pick (0-3, the index of the single correct option).\n\n${list}`;
  for (const model of MODELS) {
    for (const key of keys) {
      try {
        const res = await fetch(`${API}/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          signal: AbortSignal.timeout(90_000),
          body: JSON.stringify({
            contents: [{ role: "user", parts: [...parts, { text: instruction }] }],
            generationConfig: { responseMimeType: "application/json", responseSchema: schema, maxOutputTokens: 8000, temperature: 0 },
          }),
        });
        if (!res.ok) continue;
        const data: any = await res.json();
        const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
        const picks = new Map<number, number>();
        for (const p of JSON.parse(text)?.picks ?? []) picks.set(Number(p.n), Number(p.pick));
        if (picks.size < qs.length * 0.6) continue;
        return qs.filter((q, i) => !picks.has(i) || picks.get(i) === q.answer);
      } catch (err) {
        console.error(`study verify ${model} failed`, err);
      }
    }
  }
  return qs;
}
