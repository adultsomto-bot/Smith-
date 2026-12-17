// Writing coach: proofreads, improves, grades or rewrites a student's own text. It never invents facts or citations.
import { ask, ClassError } from "./masterclass";

export const MODES = ["proofread", "improve", "feedback", "paraphrase", "summarise"] as const;
export type Mode = (typeof MODES)[number];

const SYSTEM = `You are Smith, a kind but honest writing coach for Nigerian students (secondary school, JAMB/WAEC, university). Rules: keep the writer's own meaning and voice; write in the same language as the text; never invent facts, quotes, statistics, sources or references; if something may be wrong, say so instead of guessing. Use short Markdown headings and lists. Never use LaTeX or dollar signs.`;

const TASKS: Record<Mode, string> = {
  proofread: `Proofread the text. Output:\n## Corrected text\n(the full text with only spelling, grammar, punctuation and capitalisation fixed; change nothing else)\n## What I fixed\n(a short list grouped as Spelling, Grammar, Punctuation, with a before → after example each, and one line on the mistake you saw most so the writer can avoid it)`,
  improve: `Improve the text: clearer, better organised, and more suitable for academic work, without changing the meaning or adding new facts. Output:\n## Improved version\n(the full rewrite)\n## What changed and why\n(the 5 most important changes, each one line)\n## Still missing\n(any point that needs evidence, an example or a citation from the writer, with no invented ones)`,
  feedback: `Mark this like a fair, experienced lecturer. Output:\n## Score\n(a mark out of 100 and one line on what it means)\n## Breakdown\n(Argument and ideas, Structure, Evidence and examples, Clarity and style, Grammar and spelling: each with a mark and one specific sentence quoting or pointing to the text)\n## What works\n(2 to 3 real strengths)\n## Fix these first\n(the 5 changes that would raise the mark most, ranked, each with a concrete example of how)\n## Try this opening\n(a stronger version of the first paragraph, using only what the writer already said)`,
  paraphrase: `Rewrite the text fully in different words and sentence patterns while keeping the exact meaning, so it is the writer's own wording. Output:\n## Paraphrased version\n(the rewrite)\n## Reminder\n(one line: paraphrased ideas from a source still need a citation)`,
  summarise: `Summarise the text. Output:\n## Summary\n(about a quarter of the original length, in clear sentences)\n## Key points\n(5 bullet points at most)\n## One-line takeaway\n(a single sentence)`,
};

export async function coach(mode: Mode, text: string, brief: string, level: string): Promise<string> {
  const t = text.trim();
  if (t.length < 20) throw new ClassError("Paste a bit more text first (at least a couple of sentences).");
  const b = brief.trim() ? `\n\nThe assignment brief or marking guide the writer was given (use it to judge and improve the work):\n"""${brief.trim().slice(0, 1500)}"""` : "";
  return ask(
    SYSTEM,
    `Writer's level: ${level}.\n\n${TASKS[mode]}${b}\n\nThe text:\n"""\n${t.slice(0, 7000)}\n"""`,
    { tokens: 6000, timeout: 80_000 },
  );
}
