import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Item, Note } from "../components/ToolUi";
import { useLocalState } from "../helpers/useLocalState";
import { diffDays, studyPlan, todayStr } from "../helpers/toolkit";
import { K } from "../helpers/toolsData";

type Saved = { course: string; exam: string; topics: string; done: string[] };
const clean = (r: unknown): Saved => {
  const o = (r && typeof r === "object" ? r : {}) as Partial<Saved>;
  return { course: String(o.course ?? "").slice(0, 30), exam: typeof o.exam === "string" ? o.exam : "", topics: String(o.topics ?? "").slice(0, 4000), done: Array.isArray(o.done) ? o.done.filter((x) => typeof x === "string").slice(0, 400) : [] };
};

export default function PlannerPage() {
  return (
    <ToolPage title="Study planner">
      <Planner />
    </ToolPage>
  );
}

function Planner() {
  const [s, setS] = useLocalState<Saved>(K.plan, { course: "", exam: "", topics: "", done: [] }, clean);
  const [shown, setShown] = useState(false);
  const today = todayStr();
  const topics = s.topics.split("\n").map((t) => t.trim()).filter(Boolean);
  const plan = shown || s.done.length ? studyPlan(topics, s.exam, today) : [];
  const days = s.exam ? diffDays(s.exam, today) : 0;
  return (
    <>
      <Card title="Your exam">
        <input value={s.course} onChange={(e) => setS({ ...s, course: e.target.value })} placeholder="Course (MEE 301)" maxLength={30} aria-label="Course" />
        <input type="date" value={s.exam} onChange={(e) => setS({ ...s, exam: e.target.value })} min={today} aria-label="Exam date" />
        <textarea value={s.topics} onChange={(e) => setS({ ...s, topics: e.target.value })} placeholder={"Topics to cover, one per line:\nThermodynamics laws\nHeat engines\nFluid statics"} aria-label="Topics" style={{ minHeight: 130 }} />
        <Btn primary onClick={() => setShown(true)} disabled={!topics.length || days < 1}>Make my plan</Btn>
        {s.exam && days < 1 && <Note>Pick a date after today.</Note>}
        <Note>Topics are spread across the days left. The last days are kept for revision and past questions.</Note>
      </Card>
      {plan.length > 0 && (
        <Card title={`${s.course || "Your plan"} · ${days} day${days === 1 ? "" : "s"} to go`}>
          {plan.map((d) => (
            <div key={d.date} style={{ borderTop: "1px solid rgba(127,127,127,.2)", paddingTop: 8 }}>
              <strong style={{ color: d.date === today ? "#0b8bd1" : undefined }}>{d.date === today ? "Today" : new Date(d.date + "T00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}{d.revision ? " · revision" : ""}</strong>
              {d.items.map((t) => {
                const key = `${d.date}|${t}`;
                const on = s.done.includes(key);
                return (
                  <Item key={key}>
                    <input type="checkbox" checked={on} onChange={() => setS({ ...s, done: on ? s.done.filter((x) => x !== key) : [...s.done, key] })} aria-label={`Done: ${t}`} style={{ width: "auto" }} />
                    <span style={{ textDecoration: on ? "line-through" : "none", opacity: on ? 0.55 : 1 }}>{t}</span>
                  </Item>
                );
              })}
            </div>
          ))}
        </Card>
      )}
    </>
  );
}
