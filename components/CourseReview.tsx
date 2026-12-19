import { useState } from "react";
import { Btn, Card, Note, Row } from "./ToolUi";
import { MarkdownContent } from "./MarkdownContent";
import { QuizRunner } from "./QuizRunner";
import { toast } from "../helpers/toast";
import { buildPdfBytes } from "../helpers/pdfBuilder";
import { postExam, postQuiz, postRevision, type QuizQ, type QuizResult, type LEVELS, type LANGS } from "../endpoints/masterclass_POST.schema";
import type { Course } from "../helpers/courses";

/** Whole-course revision: a one-page revision sheet and a final exam built from the lessons the student has opened. */
export function CourseReview({ course, update }: { course: Course; update: (fn: (c: Course) => Course) => void }) {
  const [busy, setBusy] = useState("");
  const [exam, setExam] = useState<QuizQ[] | null>(null);
  const [examKey, setExamKey] = useState(0);
  const opened = course.lessons.map((l, i) => ({ l, i })).filter((x) => x.l.md);
  const lessons = opened.map(({ l }) => ({ title: l.title, text: (l.md ?? "").replace(/\[\[FIG:\d+\]\]/g, "").slice(0, 1700) }));
  const [drill, setDrill] = useState<{ index: number; questions: QuizQ[]; key: number } | null>(null);
  if (lessons.length === 0) return null;
  const ctx = { topic: course.topic, level: course.level as (typeof LEVELS)[number], language: course.language as (typeof LANGS)[number], lessons };

  const run = async (label: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(label);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); } finally { setBusy(""); }
  };
  const makeSheet = () => run("sheet", async () => {
    const r = await postRevision(ctx);
    update((c) => ({ ...c, revision: r.markdown }));
  });
  const makeExam = (weak?: string) => run("exam", async () => {
    const r = await postExam({ ...ctx, weak });
    setExam(r.questions);
    setExamKey((k) => k + 1);
  });
  // Adds a finished quiz to each lesson's record, so the weak-spot list is based on every quiz and exam, not just one.
  const record = (results: QuizResult[], fixedIndex?: number) =>
    update((c) => ({
      ...c,
      lessons: c.lessons.map((l, i) => {
        const mine = results.filter((r) => (fixedIndex !== undefined ? i === fixedIndex : r.lesson !== undefined && opened[r.lesson - 1]?.i === i));
        return mine.length ? { ...l, seen: (l.seen ?? 0) + mine.length, missed: (l.missed ?? 0) + mine.filter((r) => !r.ok).length } : l;
      }),
    }));
  const startDrill = (index: number) => run("drill", async () => {
    const l = course.lessons[index];
    const weakText = l.qa?.map((x) => x.q).join(" | ").slice(0, 300);
    const r = await postQuiz({ ...ctx, lessonTitle: l.title, lesson: l.md ?? "", weak: weakText });
    setDrill({ index, questions: r.questions, key: Date.now() });
  });
  const rate = (l: { seen?: number; missed?: number }) => ((l.missed ?? 0) / Math.max(1, l.seen ?? 0));
  const spots = course.lessons.map((l, i) => ({ l, i })).filter((x) => (x.l.seen ?? 0) >= 3).sort((a, b) => rate(b.l) - rate(a.l));
  const savePdf = () => {
    const bytes = buildPdfBytes(`${course.title}: revision sheet`, course.revision ?? "");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    a.download = "revision-sheet.pdf";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  return (
    <>
      <Card title="Revise the whole course">
        <Note>Built from the {lessons.length} lesson{lessons.length === 1 ? "" : "s"} you have opened{lessons.length < course.lessons.length ? ". Open the rest for a fuller sheet and exam" : ""}.</Note>
        <Row>
          <Btn primary disabled={!!busy} onClick={() => void makeSheet()}>{busy === "sheet" ? "SMITH IS THINKING…" : course.revision ? "Rebuild revision sheet" : "Make my revision sheet"}</Btn>
          <Btn disabled={!!busy} onClick={() => void makeExam()}>{busy === "exam" ? "SMITH IS THINKING…" : course.examBest !== undefined ? `Final exam (best ${course.examBest}%)` : "Take the final exam"}</Btn>
        </Row>
      </Card>
      {course.revision && (
        <Card title="Revision sheet">
          <MarkdownContent content={course.revision} />
          <Row><Btn onClick={savePdf}>Download PDF</Btn></Row>
        </Card>
      )}
      {spots.length > 0 && (
        <Card title="Your weak spots">
          <Note>Based on every quiz and exam you have taken in this course. The lowest scores come first.</Note>
          {spots.map(({ l, i }) => {
            const ok = Math.round((1 - rate(l)) * 100);
            return (
              <div key={i} style={{ display: "grid", gap: 4 }}>
                <Row><strong style={{ flex: 1, minWidth: 0 }}>{l.title}</strong><span style={{ color: ok < 60 ? "#dc2626" : ok < 80 ? "#d97706" : "#16a34a", fontWeight: 600 }}>{ok}% right</span></Row>
                <div style={{ height: 7, borderRadius: 999, background: "rgba(127,127,127,.2)", overflow: "hidden" }}><div style={{ width: `${ok}%`, height: "100%", background: ok < 60 ? "#dc2626" : ok < 80 ? "#d97706" : "#16a34a" }} /></div>
                <Note>{l.missed ?? 0} missed of {l.seen ?? 0} questions</Note>
                {ok < 80 && <Row><Btn disabled={!!busy} onClick={() => void startDrill(i)}>{busy === "drill" ? "SMITH IS THINKING…" : "Drill this lesson"}</Btn></Row>}
              </div>
            );
          })}
        </Card>
      )}
      {drill && (
        <Card title={`Drill: ${course.lessons[drill.index].title}`}>
          <QuizRunner key={drill.key} questions={drill.questions} busy={busy === "drill"} onDone={(sc, results) => { update((c) => ({ ...c, lessons: c.lessons.map((l, i) => (i === drill.index ? { ...l, best: Math.max(l.best ?? 0, sc) } : l)) })); record(results, drill.index); }} onRetryWeak={() => void startDrill(drill.index)} onClose={() => setDrill(null)} />
        </Card>
      )}
      {exam && (
        <Card title="Final exam">
          <QuizRunner key={examKey} questions={exam} busy={busy === "exam"} onDone={(sc, results) => { update((c) => ({ ...c, examBest: Math.max(c.examBest ?? 0, sc) })); record(results); }} onRetryWeak={(missed) => void makeExam(missed || undefined)} onClose={() => setExam(null)} />
        </Card>
      )}
    </>
  );
}
