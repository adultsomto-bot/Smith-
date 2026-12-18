import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Card, Chip, Chips, Note, Row, Grow, Big } from "../components/ToolUi";
import { GRADES, scoreNeeded } from "../helpers/toolkit";

export default function ScorePage() {
  return (
    <ToolPage title="Exam score needed">
      <Score />
    </ToolPage>
  );
}

function Score() {
  const [ca, setCa] = useState("22");
  const [caMax, setCaMax] = useState("30");
  const caN = Number(ca), caW = Number(caMax);
  return (
    <>
      <Card title="Your course so far">
        <Row>
          <Grow><label>Continuous assessment score<input value={ca} onChange={(e) => setCa(e.target.value)} inputMode="decimal" aria-label="CA score" /></label></Grow>
          <Grow><label>CA is out of<input value={caMax} onChange={(e) => setCaMax(e.target.value)} inputMode="decimal" aria-label="CA total" /></label></Grow>
        </Row>
        <Note>Most Nigerian courses are 30 CA + 70 exam. Change it if yours is different.</Note>
      </Card>
      <Card title="What you need in the exam">
        {GRADES.slice(0, 5).map((g) => {
          const r = scoreNeeded(caN, caW, g.min);
          return (
            <div key={g.letter} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <strong>{g.letter} <span style={{ opacity: 0.6, fontWeight: 400 }}>({g.min}+ total)</span></strong>
              {!r ? <span>Check your numbers</span> : r.needed === 0 ? <span style={{ color: "#15803d" }}>Already secured</span> : r.possible ? <span>{Math.ceil(r.needed * 10) / 10}% of the paper <span style={{ opacity: 0.6 }}>({Math.ceil((r.needed * r.examWeight) / 10) / 10} / {r.examWeight})</span></span> : <span style={{ color: "#b91c1c" }}>Out of reach</span>}
            </div>
          );
        })}
      </Card>
      <Card title="Try a total score">
        <Total caN={caN} />
      </Card>
    </>
  );
}

function Total({ caN }: { caN: number }) {
  const [ex, setEx] = useState("50");
  const [w, setW] = useState("70");
  const total = (Number.isFinite(caN) ? caN : 0) + (Number(ex) / 100) * Number(w);
  const g = GRADES.find((x) => total >= x.min)!;
  return (
    <>
      <Row>
        <Grow><label>Exam score (%)<input value={ex} onChange={(e) => setEx(e.target.value)} inputMode="decimal" aria-label="Exam percent" /></label></Grow>
        <Grow><label>Exam is worth<input value={w} onChange={(e) => setW(e.target.value)} inputMode="decimal" aria-label="Exam weight" /></label></Grow>
      </Row>
      <Big>{Number.isFinite(total) ? `${Math.round(total * 10) / 10} · ${g.letter}` : "—"}</Big>
      <Chips>{GRADES.map((x) => <Chip key={x.letter} on={Number.isFinite(total) && x.letter === g.letter}>{x.letter} {x.min}+</Chip>)}</Chips>
    </>
  );
}
