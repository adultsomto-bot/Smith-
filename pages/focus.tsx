import { useEffect, useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Big, Btn, Card, Chip, Chips, Item, Note, Row } from "../components/ToolUi";
import { useLocalState } from "../helpers/useLocalState";
import { dayKey, fmtClock, minsOn, streak, type Session } from "../helpers/focus";

type Run = { endAt: number; mins: number; label: string; brk?: boolean } | null;

function beep() {
  try {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new C();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.18, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.22);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch { /* no sound available */ }
}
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
  const [finished, setFinished] = useState<{ mins: number; brk: boolean } | null>(null);

  useEffect(() => {
    if (!run) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [run]);

  const left = run ? run.endAt - now : 0;
  useEffect(() => {
    if (!run || left > 0) return;
    if (!run.brk) setSessions((p) => [...p, { date: dayKey(), mins: run.mins, label: run.label }].slice(-400));
    setFinished({ mins: run.mins, brk: !!run.brk });
    setRun(null);
    beep();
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
  const weekKeys = new Set(week.map((w) => w.k));
  const byLabel = Object.entries(sessions.filter((x) => weekKeys.has(x.date)).reduce<Record<string, number>>((a, x) => ({ ...a, [x.label || "General"]: (a[x.label || "General"] ?? 0) + x.mins }), {})).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const maxM = Math.max(30, ...week.map((w) => w.m));

  return (
    <>
      <Card title="Stay on one thing">
        <Big>{run ? fmtClock(left) : fmtClock(mins * 60_000)}</Big>
        {finished && !run && (
          <Note>{finished.brk ? "Break over. Ready for another round?" : `Round done: ${finished.mins} minutes. Well done! Take a short break before the next one.`}</Note>
        )}
        {finished && !finished.brk && !run && (
          <Row>
            <Btn onClick={() => { const t = Date.now(); setNow(t); setFinished(null); setRun({ endAt: t + 5 * 60_000, mins: 5, label: "Break", brk: true }); }}>5 min break</Btn>
            <Btn onClick={() => { const t = Date.now(); setNow(t); setFinished(null); setRun({ endAt: t + 15 * 60_000, mins: 15, label: "Long break", brk: true }); }}>15 min break</Btn>
          </Row>
        )}
        {run ? (
          <>
            <Note>{run.brk ? "Break time. Stand up, stretch, drink water. " : run.label ? `Working on: ${run.label}. ` : ""}{run.brk ? "" : "Put your phone down. "} The timer keeps counting even if you leave this page.</Note>
            <Btn onClick={() => setRun(null)}>{run.brk ? "Skip break" : "Give up this round"}</Btn>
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
            <Btn primary onClick={() => { const t = Date.now(); setNow(t); setFinished(null); setRun({ endAt: t + mins * 60_000, mins, label: label.trim() }); }}>Start</Btn>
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
        {byLabel.length > 0 && (
          <Note>This week by subject: {byLabel.map(([l, m]) => `${l} ${m} min`).join(" · ")}</Note>
        )}
        <Note>Finish a round to count it. Giving up and breaks do not count.</Note>
      </Card>
    </>
  );
}
