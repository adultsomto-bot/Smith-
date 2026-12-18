import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Big, Chip, Chips, Note, Row, Grow } from "../components/ToolUi";
import { calc, fmtNum } from "../helpers/toolkit";

const KEYS = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "0", ".", "(", ")", "+", "^", "%", "!"];
const FN = ["sin(", "cos(", "tan(", "asin(", "acos(", "atan(", "√(", "ln(", "log(", "exp(", "π", "e", "ans"];

export default function CalculatorPage() {
  return (
    <ToolPage title="Scientific calculator">
      <Calc />
    </ToolPage>
  );
}

function Calc() {
  const [text, setText] = useState("");
  const [deg, setDeg] = useState(true);
  const [ans, setAns] = useState(0);
  const [hist, setHist] = useState<{ e: string; r: string }[]>([]);
  const res = text.trim() ? calc(text, deg, ans) : null;
  const add = (s: string) => setText((t) => t + s);
  const equals = () => {
    if (res?.ok) { setAns(res.value); setHist((h) => [{ e: text, r: fmtNum(res.value) }, ...h].slice(0, 15)); setText(fmtNum(res.value)); }
  };
  return (
    <>
      <Card>
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && equals()} placeholder="e.g. 2*sin(30) + sqrt(16)" inputMode="text" aria-label="Expression" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        <Big>{res ? (res.ok ? fmtNum(res.value) : "") : "0"}</Big>
        {res && !res.ok && <Note>{res.error}</Note>}
        <Chips>
          <Chip on={deg} onClick={() => setDeg(true)}>Degrees</Chip>
          <Chip on={!deg} onClick={() => setDeg(false)}>Radians</Chip>
        </Chips>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
          {KEYS.map((k) => <Btn key={k} onClick={() => add(k === "−" ? "-" : k)}>{k}</Btn>)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
          {FN.map((k) => <Btn key={k} onClick={() => add(k)}>{k}</Btn>)}
        </div>
        <Row>
          <Grow><Btn onClick={() => setText((t) => t.slice(0, -1))}>⌫</Btn></Grow>
          <Grow><Btn onClick={() => setText("")}>Clear</Btn></Grow>
          <Grow><Btn primary onClick={equals} disabled={!res?.ok}>=</Btn></Grow>
        </Row>
      </Card>
      {hist.length > 0 && (
        <Card title="History">
          {hist.map((h, i) => (
            <button key={i} type="button" onClick={() => setText(h.r)} style={{ all: "unset", cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 12, padding: "4px 0" }}>
              <span style={{ opacity: 0.7 }}>{h.e}</span><strong>{h.r}</strong>
            </button>
          ))}
        </Card>
      )}
    </>
  );
}
