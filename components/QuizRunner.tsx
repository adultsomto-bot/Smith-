import { useState } from "react";
import { Btn, Note, Row } from "./ToolUi";
import type { QuizQ, QuizResult } from "../endpoints/masterclass_POST.schema";

/** Multiple-choice questions with instant feedback and the reason for each answer. */
export function QuizRunner({ questions, onDone, onRetryWeak, onClose, busy }: { questions: QuizQ[]; onDone: (score: number, results: QuizResult[]) => void; onRetryWeak: (missed: string) => void; onClose: () => void; busy?: boolean }) {
  const [picked, setPicked] = useState<number[]>([]);
  const answered = picked.filter((p) => p !== undefined).length;
  const finished = answered === questions.length;
  const right = questions.filter((x, i) => picked[i] === x.answer).length;
  const score = Math.round((right / questions.length) * 100);
  const missed = questions.filter((x, i) => picked[i] !== undefined && picked[i] !== x.answer).map((x) => x.q).join(" | ").slice(0, 380);

  const choose = (qi: number, oi: number) => {
    if (picked[qi] !== undefined) return;
    const next = [...picked];
    next[qi] = oi;
    setPicked(next);
    if (next.filter((p) => p !== undefined).length === questions.length) onDone(Math.round((questions.filter((x, i) => next[i] === x.answer).length / questions.length) * 100), questions.map((x, i) => ({ lesson: x.lesson, ok: next[i] === x.answer })));
  };

  return (
    <>
      <Note>{answered} of {questions.length} answered</Note>
      {questions.map((x, qi) => (
        <div key={qi} style={{ display: "flex", flexDirection: "column", gap: 6, borderTop: qi ? "1px solid rgba(127,127,127,.25)" : 0, paddingTop: qi ? 10 : 0 }}>
          <strong>{qi + 1}. {x.q}</strong>
          {x.options.map((o, oi) => {
            const got = picked[qi] !== undefined;
            const ok = got && oi === x.answer;
            const bad = got && picked[qi] === oi && oi !== x.answer;
            return (
              <button key={oi} type="button" disabled={got} onClick={() => choose(qi, oi)} style={{ textAlign: "left", padding: "10px 12px", borderRadius: 10, font: "inherit", color: "inherit", cursor: got ? "default" : "pointer", minHeight: 44, border: `1px solid ${ok ? "#16a34a" : bad ? "#dc2626" : "rgba(127,127,127,.35)"}`, background: ok ? "rgba(22,163,74,.12)" : bad ? "rgba(220,38,38,.1)" : "transparent" }}>
                {String.fromCharCode(65 + oi)}. {o}{ok ? "  ✓" : bad ? "  ✗" : ""}
              </button>
            );
          })}
          {picked[qi] !== undefined && <Note>{picked[qi] === x.answer ? "Correct. " : `The answer is ${String.fromCharCode(65 + x.answer)}. `}{x.why}</Note>}
        </div>
      ))}
      {finished && (
        <>
          <Note>{`You got ${right} of ${questions.length} (${score}%). `}{score >= 80 ? "Excellent." : score >= 60 ? "Good. Read the reasons for the ones you missed." : "Go back over the lessons you missed, then retake."}</Note>
          <Row>
            {score < 100 && <Btn primary disabled={busy} onClick={() => onRetryWeak(missed)}>{busy ? "SMITH IS THINKING…" : "Retake on my weak points"}</Btn>}
            <Btn onClick={onClose}>Close</Btn>
          </Row>
        </>
      )}
    </>
  );
}
