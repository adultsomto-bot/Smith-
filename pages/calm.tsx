import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Note, Row } from "../components/ToolUi";
import { askSmith } from "../helpers/handoff";
import { useLocalState } from "../helpers/useLocalState";

const MOODS = [
  { v: 5, face: "😄", label: "Great" },
  { v: 4, face: "🙂", label: "Good" },
  { v: 3, face: "😐", label: "Flat" },
  { v: 2, face: "😔", label: "Low" },
  { v: 1, face: "😫", label: "Stressed" },
];
type Log = { date: string; v: number };
const todayKey = () => new Date().toISOString().slice(0, 10);
const PHASES = [
  { text: "Breathe in", secs: 4, scale: 1.25 },
  { text: "Hold", secs: 4, scale: 1.25 },
  { text: "Breathe out slowly", secs: 6, scale: 0.8 },
];

const TIPS = [
  "Drink a glass of water and stand up for two minutes.",
  "Write down the one thing that is worrying you most. Then write the smallest next step.",
  "Study in 25-minute blocks with a 5-minute break. Start with the easiest topic.",
  "Sleep beats an all-nighter: stop studying 30 minutes before bed and put the phone away.",
  "Tell one person you trust how you are feeling. You do not have to carry it alone.",
];

export default function CalmPage() {
  return (
    <ToolPage title="Calm and check-in">
      <Calm />
    </ToolPage>
  );
}

function Breathing() {
  const [on, setOn] = useState(false);
  const [tick, setTick] = useState(0);
  const [rounds, setRounds] = useState(0);
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [on]);
  const cycle = PHASES.reduce((n, p) => n + p.secs, 0);
  const pos = tick % cycle;
  let acc = 0;
  let phase = PHASES[0];
  let left = PHASES[0].secs;
  for (const p of PHASES) {
    if (pos < acc + p.secs) {
      phase = p;
      left = acc + p.secs - pos;
      break;
    }
    acc += p.secs;
  }
  useEffect(() => {
    if (on && tick > 0 && tick % cycle === 0) setRounds((r) => r + 1);
  }, [tick, on, cycle]);
  return (
    <Card title="One-minute breathing">
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, padding: "10px 0" }}>
        <div
          aria-hidden
          style={{
            width: 120,
            height: 120,
            borderRadius: "50%",
            background: "radial-gradient(circle at 35% 30%, #7dd3fc, #0284c7)",
            transform: `scale(${on ? phase.scale : 1})`,
            transition: `transform ${on ? phase.secs : 0.4}s ease-in-out`,
          }}
        />
        <div role="status" style={{ fontWeight: 600, minHeight: 24 }}>{on ? `${phase.text} · ${left}` : "Tap start and follow the circle."}</div>
        <Btn primary onClick={() => { setTick(0); setRounds(0); setOn((v) => !v); }}>{on ? "Stop" : "Start"}</Btn>
        {rounds > 0 && <Note>{rounds} round{rounds === 1 ? "" : "s"} done. Well done.</Note>}
      </div>
    </Card>
  );
}

function Calm() {
  const navigate = useNavigate();
  const [log, setLog] = useLocalState<Log[]>("smith.mood", [], (r) => (Array.isArray(r) ? (r as Log[]).filter((x) => x && typeof x.v === "number").slice(-60) : []));
  const today = log.find((l) => l.date === todayKey());
  const pick = (v: number) => setLog((l) => [...l.filter((x) => x.date !== todayKey()), { date: todayKey(), v }].slice(-60));
  const last7 = [...log].slice(-7);
  const avg = last7.length ? last7.reduce((n, x) => n + x.v, 0) / last7.length : 0;
  const m = MOODS.find((x) => x.v === today?.v);

  return (
    <>
      <Card title="How are you today?">
        <Row>
          {MOODS.map((x) => (
            <button key={x.v} type="button" aria-label={x.label} onClick={() => pick(x.v)} style={{ flex: 1, fontSize: "1.7rem", padding: "8px 0", borderRadius: 14, border: today?.v === x.v ? "2px solid #0b8bd1" : "1px solid var(--border)", background: "transparent", cursor: "pointer" }}>
              {x.face}
            </button>
          ))}
        </Row>
        {m && <Note>You said "{m.label}" today.</Note>}
        {last7.length >= 3 && <Note>Your last {last7.length} check-ins average {avg.toFixed(1)} out of 5{avg < 2.5 ? ". It has been a heavy few days. Please talk to someone you trust, or to Smith." : "."}</Note>}
        <Btn onClick={() => askSmith(m ? `I'm feeling ${m.label.toLowerCase()} today. Please listen first, be kind, and then suggest one small helpful thing I can do.` : "I want to talk about how I'm feeling. Please listen first and be kind.", navigate)}>Talk to Smith about it</Btn>
      </Card>

      <Breathing />

      <Card title="Small resets">
        {TIPS.map((t) => <Note key={t}>• {t}</Note>)}
      </Card>

      <Card>
        <Note>Smith can listen and help you think, but it is not a doctor or a counsellor. If you feel unsafe, or you are thinking about harming yourself, tell someone you trust right now, go to someone close to you, or call emergency services (112 in Nigeria). Your university's counselling centre can help too.</Note>
      </Card>
    </>
  );
}
