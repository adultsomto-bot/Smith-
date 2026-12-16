import { useEffect, useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Big, Btn, Card, Chip, Chips, Item, Note, Row } from "../components/ToolUi";
import { useLocalState } from "../helpers/useLocalState";
import { dayKey, fmtClock, minsOn, streak, type Session } from "../helpers/focus";

type Run = { endAt: number; mins: number; label: string } | null;
const PRESETS = [15, 25, 45, 60];

export default function FocusPage() {
  return (
    <ToolPage title="Focus timer">
      <Focus />
    </ToolPage>
  );
}

function Focus() {
  const [sessions, setSessions] = useLocalState<Session[]>("smith:focus:sessions", [], (r) => (Array.isArray(r) ? (r as Session[]).slice(-400) : []));
  const [run, setRun] = useLocalState<Run>("smith:focus:run", null, (r) => (r && typeof r === "object" && "endAt" in r ? (r as Run) : null));
  const [mins, setMins] = useState(25);
  const [label, setLabel] = useState("");
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!run) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [run]);

  const left = run ? run.endAt - now : 0;
  useEffect(() => {
    if (!run || left > 0) return;
    setSessions((p) => [...p, { date: dayKey(), mins: run.mins, label: run.label }].slice(-400));
    setRun(null);
    try { navigator.vibrate?.([300, 150, 300]); } catch { /* not supported */ }
  }, [run, left, setRun, setSessions]);

  useEffect(() => {
    if (!run) return;
    const old = document.title;
    document.title = `${fmtClock(left)} · Focus`;
    return () => { document.title = old; };
  }, [run, left]);

  const today = dayKey();
  const todayMins = minsOn(sessions, today);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86_400_000);
    const k = dayKey(d);
    return { k, m: minsOn(sessions, k), name: d.toLocaleDateString(undefined, { weekday: "short" }) };
  });
  const maxM = Math.max(30, ...week.map((w) => w.m));

  return (
    <>
      <Card title="Stay on one thing">
        <Big>{run ? fmtClock(left) : fmtClock(mins * 60_000)}</Big>
        {run ? (
          <>
            <Note>{run.label ? `Working on: ${run.label}. ` : ""}Put your phone down. The timer keeps counting even if you leave this page.</Note>
            <Btn onClick={() => setRun(null)}>Give up this round</Btn>
          </>
        ) : (
          <>
            <Chips>
              {PRESETS.map((p) => (
                <Chip key={p} on={mins === p} onClick={() => setMins(p)}>{p} min</Chip>
              ))}
            </Chips>
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="What are you working on? (optional)" maxLength={60} aria-label="What are you working on"
              style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "inherit", font: "inherit" }} />
            <Btn primary onClick={() => { const t = Date.now(); setNow(t); setRun({ endAt: t + mins * 60_000, mins, label: label.trim() }); }}>Start</Btn>
          </>
        )}
      </Card>
      <Card title="Your focus">
        <Row><Item><strong>{todayMins}</strong> min today</Item><Item><strong>{streak(sessions)}</strong> day streak</Item></Row>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 90 }}>
          {week.map((w) => (
            <div key={w.k} style={{ flex: 1, textAlign: "center", fontSize: 11 }}>
              <div style={{ height: Math.max(3, (w.m / maxM) * 64), borderRadius: 4, background: "var(--primary, #38bdf8)", opacity: w.m ? 1 : 0.2 }} title={`${w.m} min`} />
              {w.name}
            </div>
          ))}
        </div>
        <Note>Finish a round to count it. Giving up does not.</Note>
      </Card>
    </>
  );
}
