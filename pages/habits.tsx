import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Note, Row, Grow } from "../components/ToolUi";
import { useLocalState } from "../helpers/useLocalState";
import { addDays, streak, todayStr, type Habit } from "../helpers/toolkit";
import { arr, K, uid } from "../helpers/toolsData";

const clean = (r: unknown) => arr<Habit>(r, (x) => typeof x.name === "string").map((h) => ({ id: String(h.id ?? uid()), name: h.name.slice(0, 40), days: Array.isArray(h.days) ? h.days.filter((d: unknown) => typeof d === "string").slice(-400) : [] }));
const IDEAS = ["Read for 30 minutes", "Revise today's notes", "Drink water", "Exercise", "Pray or reflect", "Sleep before 11 pm"];

export default function HabitsPage() {
  return (
    <ToolPage title="Habit tracker">
      <Habits />
    </ToolPage>
  );
}

function Habits() {
  const [habits, setHabits] = useLocalState<Habit[]>(K.habits, [], clean);
  const [name, setName] = useState("");
  const today = todayStr();
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const toggle = (id: string, day: string) => setHabits((p) => p.map((h) => (h.id === id ? { ...h, days: h.days.includes(day) ? h.days.filter((d) => d !== day) : [...h.days, day] } : h)));
  const add = (n: string) => { if (n.trim() && !habits.some((h) => h.name.toLowerCase() === n.trim().toLowerCase())) setHabits((p) => [...p, { id: uid(), name: n.trim(), days: [] }]); setName(""); };
  return (
    <>
      <Card title="Add a habit">
        <Row>
          <Grow><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Revise for 1 hour" maxLength={40} aria-label="Habit" onKeyDown={(e) => e.key === "Enter" && add(name)} /></Grow>
          <Btn primary disabled={!name.trim()} onClick={() => add(name)}>Add</Btn>
        </Row>
        {habits.length === 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{IDEAS.map((i) => <Btn key={i} onClick={() => add(i)}>{i}</Btn>)}</div>}
      </Card>
      {habits.map((h) => (
        <Card key={h.id} title={h.name}>
          <Row>
            <Grow><strong>{streak(h.days, today)} day streak</strong> <span style={{ opacity: 0.7 }}>· {h.days.filter((d) => week.includes(d)).length}/7 this week</span></Grow>
            <Btn onClick={() => setHabits((p) => p.filter((x) => x.id !== h.id))} aria-label={`Delete ${h.name}`}>✕</Btn>
          </Row>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
            {week.map((d) => {
              const on = h.days.includes(d);
              return (
                <button key={d} type="button" onClick={() => toggle(h.id, d)} aria-pressed={on} aria-label={`${h.name} on ${d}`} style={{ padding: "8px 0", borderRadius: 10, border: "1px solid rgba(127,127,127,.35)", background: on ? "#0b8bd1" : "transparent", color: on ? "#fff" : "inherit", font: "inherit", fontSize: 12, outline: d === today ? "2px solid #0b8bd1" : undefined }}>
                  {new Date(d + "T00:00").toLocaleDateString(undefined, { weekday: "narrow" })}
                  <div style={{ fontSize: 11 }}>{on ? "✓" : d.slice(8)}</div>
                </button>
              );
            })}
          </div>
        </Card>
      ))}
      <Note>Tap a day to tick it. Your streak counts days in a row, ending today or yesterday.</Note>
    </>
  );
}
