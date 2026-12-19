import { useState } from "react";
import { Btn, Card, Chip, Chips, Note, Row } from "./ToolUi";
import { MarkdownContent } from "./MarkdownContent";
import { toast } from "../helpers/toast";
import { postAsk, postExplain, postQuiz, MODES, type QuizQ, type LEVELS, type LANGS } from "../endpoints/masterclass_POST.schema";
import type { Course, Lesson } from "../helpers/courses";

const MODE_LABEL: Record<(typeof MODES)[number], string> = {
  simpler: "Explain simpler",
  analogy: "Real-life analogy",
  examples: "More examples",
  steps: "Slower, step by step",
  exam: "How it's asked in exams",
};
const field = { padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "inherit", font: "inherit", width: "100%", minWidth: 0 } as const;

type Update = (fn: (l: Lesson) => Lesson) => void;

/** Everything a student needs when a lesson did not click: other explanations, questions, and a quiz. */
export function LessonTutor({ course, lesson, index, update }: { course: Course; lesson: Lesson; index: number; update: Update }) {
  const [busy, setBusy] = useState("");
  const [q, setQ] = useState("");
  const [quiz, setQuiz] = useState<QuizQ[] | null>(null);
  const [picked, setPicked] = useState<number[]>([]);

  const ctx = { topic: course.topic, level: course.level as (typeof LEVELS)[number], language: course.language as (typeof LANGS)[number], lessonTitle: lesson.title, lesson: lesson.md ?? "" };
  const run = async (label: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(label);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); } finally { setBusy(""); }
  };

  const explain = (mode: (typeof MODES)[number]) =>
    run("SMITH IS THINKING…", async () => {
      const r = await postExplain({ ...ctx, mode });
      update((l) => ({ ...l, extras: [...(l.extras ?? []), { label: MODE_LABEL[mode], md: r.markdown }].slice(-8) }));
    });
  const ask = () =>
    run("SMITH IS THINKING…", async () => {
      const question = q.trim();
      const r = await postAsk({ ...ctx, question });
      update((l) => ({ ...l, qa: [...(l.qa ?? []), { q: question, a: r.markdown }].slice(-12) }));
      setQ("");
    });
  const startQuiz = (weak?: string) =>
    run("SMITH IS THINKING…", async () => {
      const r = await postQuiz({ ...ctx, weak });
      setQuiz(r.questions);
      setPicked([]);
    });

  const answered = quiz ? picked.filter((p) => p !== undefined && p >= 0).length : 0;
  const finished = !!quiz && answered === quiz.length;
  const score = quiz && finished ? Math.round((quiz.filter((x, i) => picked[i] === x.answer).length / quiz.length) * 100) : 0;
  const missed = quiz ? quiz.filter((x, i) => picked[i] !== undefined && picked[i] !== x.answer).map((x) => x.q).join(" | ").slice(0, 380) : "";

  const choose = (qi: number, oi: number) => {
    if (!quiz || picked[qi] !== undefined) return;
    const next = [...picked];
    next[qi] = oi;
    setPicked(next);
    if (next.filter((p) => p !== undefined).length === quiz.length) {
      const sc = Math.round((quiz.filter((x, i) => next[i] === x.answer).length / quiz.length) * 100);
      const wrong = quiz.filter((x, i) => next[i] !== x.answer).length;
      update((l) => ({ ...l, best: Math.max(l.best ?? 0, sc), seen: (l.seen ?? 0) + quiz.length, missed: (l.missed ?? 0) + wrong }));
    }
  };

  return (
    <>
      <Card title="Didn't understand? Try another way">
        <Note>Pick how you want it explained. Smith teaches it again without repeating the lesson.</Note>
        <Chips>{MODES.map((m) => <Chip key={m} disabled={!!busy} onClick={() => void explain(m)}>{MODE_LABEL[m]}</Chip>)}</Chips>
        {busy && <Note>{busy}</Note>}
        {(lesson.extras ?? []).map((e, i) => (
          <div key={i} style={{ borderTop: "1px solid rgba(127,127,127,.25)", paddingTop: 10 }}>
            <strong>{e.label}</strong>
            <MarkdownContent content={e.md} />
          </div>
        ))}
      </Card>

      <Card title="Ask a question about this lesson">
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={600} placeholder="e.g. Why do we divide by 2 here?" aria-label="Your question" style={field} onKeyDown={(e) => e.key === "Enter" && q.trim().length > 1 && void ask()} />
        <Btn primary disabled={!!busy || q.trim().length < 2} onClick={() => void ask()}>{busy ? "SMITH IS THINKING…" : "Ask"}</Btn>
        {(lesson.qa ?? []).map((x, i) => (
          <div key={i} style={{ borderTop: "1px solid rgba(127,127,127,.25)", paddingTop: 10 }}>
            <strong>You: {x.q}</strong>
            <MarkdownContent content={x.a} />
          </div>
        ))}
      </Card>

      <Card title="Check that you understood">
        {!quiz && (
          <>
            <Note>{lesson.best !== undefined ? `Your best score on this lesson: ${lesson.best}%. ` : ""}Five quick questions. You see the reason after each answer.</Note>
            <Btn primary disabled={!!busy} onClick={() => void startQuiz()}>{busy ? "SMITH IS THINKING…" : lesson.best !== undefined ? "Try a new quiz" : "Start quiz"}</Btn>
          </>
        )}
        {quiz && quiz.map((x, qi) => (
          <div key={qi} style={{ display: "flex", flexDirection: "column", gap: 6, borderTop: qi ? "1px solid rgba(127,127,127,.25)" : 0, paddingTop: qi ? 10 : 0 }}>
            <strong>{qi + 1}. {x.q}</strong>
            {x.options.map((o, oi) => {
              const got = picked[qi] !== undefined;
              const right = got && oi === x.answer;
              const wrong = got && picked[qi] === oi && oi !== x.answer;
              return (
                <button key={oi} type="button" disabled={got} onClick={() => choose(qi, oi)} style={{ textAlign: "left", padding: "10px 12px", borderRadius: 10, font: "inherit", color: "inherit", cursor: got ? "default" : "pointer", minHeight: 44, border: `1px solid ${right ? "#16a34a" : wrong ? "#dc2626" : "rgba(127,127,127,.35)"}`, background: right ? "rgba(22,163,74,.12)" : wrong ? "rgba(220,38,38,.1)" : "transparent" }}>
                  {String.fromCharCode(65 + oi)}. {o}{right ? "  ✓" : wrong ? "  ✗" : ""}
                </button>
              );
            })}
            {picked[qi] !== undefined && <Note>{picked[qi] === x.answer ? "Correct. " : `The answer is ${String.fromCharCode(65 + x.answer)}. `}{x.why}</Note>}
          </div>
        ))}
        {finished && (
          <>
            <Note>{score >= 80 ? `Excellent: ${score}%. You understood this lesson.` : score >= 60 ? `Good: ${score}%. Read the reasons above for the ones you missed.` : `${score}%. This lesson needs another look. Try "Explain simpler" above, then retake the quiz.`}</Note>
            <Row>
              <Btn primary disabled={!!busy} onClick={() => void startQuiz(missed || undefined)}>{score < 100 ? "Retake on my weak points" : "New quiz"}</Btn>
              {score < 70 && <Btn disabled={!!busy} onClick={() => void explain("simpler")}>Explain simpler</Btn>}
              <Btn onClick={() => { setQuiz(null); setPicked([]); }}>Close</Btn>
            </Row>
          </>
        )}
      </Card>
    </>
  );
}
