import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Item, Note, Row, Grow } from "../components/ToolUi";
import { useLocalState } from "../helpers/useLocalState";
import { diffDays, todayStr } from "../helpers/toolkit";
import { arr, K, uid, type Exam } from "../helpers/toolsData";

const clean = (r: unknown) => arr<Exam>(r, (x) => typeof x.date === "string").map((e) => ({ id: String(e.id ?? uid()), course: String(e.course ?? "").slice(0, 30), date: e.date, note: String(e.note ?? "").slice(0, 80) }));
const left = (n: number) => (n < 0 ? "done" : n === 0 ? "TODAY" : n === 1 ? "tomorrow" : `${n} days`);

export default function ExamsPage() {
  return (
    <ToolPage title="Exam countdown">
      <Exams />
    </ToolPage>
  );
}

function Exams() {
  const [list, setList] = useLocalState<Exam[]>(K.exams, [], clean);
  const [course, setCourse] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const today = todayStr();
  const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = sorted.filter((e) => diffDays(e.date, today) >= 0);
  const past = sorted.filter((e) => diffDays(e.date, today) < 0);
  const next = upcoming[0];
  return (
    <>
      {next && (
        <Card title="Next exam">
          <div style={{ fontSize: 40, fontWeight: 700, lineHeight: 1 }}>{left(diffDays(next.date, today))}</div>
          <strong>{next.course || "Exam"}</strong>
          <Note>{new Date(next.date + "T00:00").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}{next.note ? ` · ${next.note}` : ""}</Note>
        </Card>
      )}
      <Card title="Add an exam">
        <input value={course} onChange={(e) => setCourse(e.target.value)} placeholder="Course (MEE 301)" maxLength={30} aria-label="Course" />
        <Row>
          <Grow><input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Exam date" /></Grow>
          <Grow><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Time or hall (optional)" maxLength={80} aria-label="Note" /></Grow>
        </Row>
        <Btn primary disabled={!course.trim() || !date} onClick={() => { setList((p) => [...p, { id: uid(), course: course.trim().toUpperCase(), date, note: note.trim() }]); setCourse(""); setNote(""); }}>Add</Btn>
      </Card>
      <Card title={upcoming.length ? "Coming up" : "No exams yet"}>
        {upcoming.map((e) => (
          <Item key={e.id}>
            <Grow><strong>{e.course}</strong><div style={{ fontSize: 12.5, opacity: 0.75 }}>{e.date}{e.note ? ` · ${e.note}` : ""}</div></Grow>
            <strong style={{ color: diffDays(e.date, today) <= 3 ? "#dc2626" : undefined }}>{left(diffDays(e.date, today))}</strong>
            <Btn onClick={() => setList((p) => p.filter((x) => x.id !== e.id))} aria-label={`Delete ${e.course}`}>✕</Btn>
          </Item>
        ))}
        {upcoming.length === 0 && <Note>Add your exam dates and see how many days are left for each course.</Note>}
      </Card>
      {past.length > 0 && <Btn onClick={() => setList((p) => p.filter((e) => diffDays(e.date, today) >= 0))}>Clear {past.length} finished</Btn>}
    </>
  );
}
