import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Bar, Btn, Card, Item, Note, Row, Grow } from "../components/ToolUi";
import { useLocalState } from "../helpers/useLocalState";
import { attendancePct, canMiss, mustAttend } from "../helpers/toolkit";
import { arr, K, uid, type Course } from "../helpers/toolsData";

const MIN = 75; // most Nigerian universities need 75% attendance to sit the exam
const clean = (r: unknown) => arr<Course>(r, (x) => typeof x.name === "string").map((c) => ({ id: String(c.id ?? uid()), name: c.name.slice(0, 30), present: Math.max(0, Number(c.present) || 0), absent: Math.max(0, Number(c.absent) || 0) }));

export default function AttendancePage() {
  return (
    <ToolPage title="Attendance tracker">
      <Attend />
    </ToolPage>
  );
}

function Attend() {
  const [courses, setCourses] = useLocalState<Course[]>(K.attend, [], clean);
  const [name, setName] = useState("");
  const bump = (id: string, k: "present" | "absent", d: number) => setCourses((p) => p.map((c) => (c.id === id ? { ...c, [k]: Math.max(0, c[k] + d) } : c)));
  return (
    <>
      <Card title="Add a course">
        <Row>
          <Grow><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Course (PHY 101)" maxLength={30} aria-label="Course" onKeyDown={(e) => e.key === "Enter" && name.trim() && (setCourses((p) => [...p, { id: uid(), name: name.trim().toUpperCase(), present: 0, absent: 0 }]), setName(""))} /></Grow>
          <Btn primary disabled={!name.trim()} onClick={() => { setCourses((p) => [...p, { id: uid(), name: name.trim().toUpperCase(), present: 0, absent: 0 }]); setName(""); }}>Add</Btn>
        </Row>
        <Note>Tap "Attended" or "Missed" after each class. Smith warns you when you drop under {MIN}%.</Note>
      </Card>
      {courses.map((c) => {
        const total = c.present + c.absent;
        const pct = attendancePct(c.present, total);
        const low = total > 0 && pct < MIN;
        return (
          <Card key={c.id} title={c.name}>
            <Row><Grow><strong style={{ fontSize: 26, color: low ? "#dc2626" : "#15803d" }}>{pct}%</strong> <span style={{ opacity: 0.7 }}>({c.present} of {total} classes)</span></Grow><Btn onClick={() => setCourses((p) => p.filter((x) => x.id !== c.id))} aria-label={`Delete ${c.name}`}>✕</Btn></Row>
            <Bar percent={pct} />
            <Note>{total === 0 ? "No classes recorded yet." : low ? `Below ${MIN}%. Attend the next ${mustAttend(c.present, total, MIN)} class${mustAttend(c.present, total, MIN) === 1 ? "" : "es"} in a row to get back to ${MIN}%.` : `You can still miss ${canMiss(c.present, total, MIN)} class${canMiss(c.present, total, MIN) === 1 ? "" : "es"} and stay at ${MIN}%.`}</Note>
            <Row>
              <Grow><Btn primary onClick={() => bump(c.id, "present", 1)}>Attended</Btn></Grow>
              <Grow><Btn onClick={() => bump(c.id, "absent", 1)}>Missed</Btn></Grow>
            </Row>
            <Row>
              <Note>Wrong tap?</Note>
              <Btn onClick={() => bump(c.id, "present", -1)} disabled={c.present === 0}>Remove one attended</Btn>
              <Btn onClick={() => bump(c.id, "absent", -1)} disabled={c.absent === 0}>Remove one missed</Btn>
            </Row>
          </Card>
        );
      })}
      {courses.length === 0 && <Item><Note>No courses yet.</Note></Item>}
    </>
  );
}
