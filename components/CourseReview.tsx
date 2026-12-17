import { useState } from "react";
import { Btn, Card, Note, Row } from "./ToolUi";
import { MarkdownContent } from "./MarkdownContent";
import { QuizRunner } from "./QuizRunner";
import { toast } from "../helpers/toast";
import { buildPdfBytes } from "../helpers/pdfBuilder";
import { postExam, postRevision, type QuizQ, type LEVELS, type LANGS } from "../endpoints/masterclass_POST.schema";
import type { Course } from "../helpers/courses";

/** Whole-course revision: a one-page revision sheet and a final exam built from the lessons the student has opened. */
export function CourseReview({ course, update }: { course: Course; update: (fn: (c: Course) => Course) => void }) {
  const [busy, setBusy] = useState("");
  const [exam, setExam] = useState<QuizQ[] | null>(null);
  const [examKey, setExamKey] = useState(0);
  const lessons = course.lessons.filter((l) => l.md).map((l) => ({ title: l.title, text: (l.md ?? "").replace(/\[\[FIG:\d+\]\]/g, "").slice(0, 1700) }));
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
      {exam && (
        <Card title="Final exam">
          <QuizRunner key={examKey} questions={exam} busy={busy === "exam"} onDone={(sc) => update((c) => ({ ...c, examBest: Math.max(c.examBest ?? 0, sc) }))} onRetryWeak={(missed) => void makeExam(missed || undefined)} onClose={() => setExam(null)} />
        </Card>
      )}
    </>
  );
}
