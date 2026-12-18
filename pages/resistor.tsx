import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Card, Chip, Chips, Big, Note } from "../components/ToolUi";
import { COLORS, resistor } from "../helpers/toolkit";

const DIGIT = COLORS.filter((c) => c.digit !== null).map((c) => c.id);
const MULT = COLORS.map((c) => c.id);
const TOL = COLORS.filter((c) => c.tol !== null).map((c) => c.id);
const hex = (id: string) => COLORS.find((c) => c.id === id)!.hex;

export default function ResistorPage() {
  return (
    <ToolPage title="Resistor colour code">
      <Res />
    </ToolPage>
  );
}

function Res() {
  const [n, setN] = useState<4 | 5>(4);
  const [b4, setB4] = useState<string[]>(["yellow", "violet", "red", "gold"]);
  const [b5, setB5] = useState<string[]>(["brown", "black", "black", "red", "brown"]);
  // 4 bands: digit, digit, multiplier, tolerance. 5 bands: digit, digit, digit, multiplier, tolerance.
  const slots = n === 4 ? [DIGIT, DIGIT, MULT, TOL] : [DIGIT, DIGIT, DIGIT, MULT, TOL];
  const cur = n === 4 ? b4 : b5;
  const result = resistor(cur);
  const set = (slot: number, id: string) => (n === 4 ? setB4 : setB5)((p) => p.map((x, i) => (i === slot ? id : x)));
  return (
    <>
      <Card>
        <Chips>
          <Chip on={n === 4} onClick={() => setN(4)}>4 bands</Chip>
          <Chip on={n === 5} onClick={() => setN(5)}>5 bands</Chip>
        </Chips>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 0, margin: "8px 0" }}>
          <div style={{ width: 28, height: 6, background: "#9ca3af" }} />
          <div style={{ display: "flex", gap: 10, padding: "14px 22px", background: "#e8d5b0", borderRadius: 16 }}>
            {cur.map((b, i) => <div key={i} style={{ width: 14, height: 56, background: hex(b), border: "1px solid rgba(0,0,0,.25)", borderRadius: 3 }} />)}
          </div>
          <div style={{ width: 28, height: 6, background: "#9ca3af" }} />
        </div>
        <Big>{result ? result.text : "—"}</Big>
        {result && <Note>Between {(result.ohms * (1 - result.tol / 100)).toPrecision(4)} Ω and {(result.ohms * (1 + result.tol / 100)).toPrecision(4)} Ω.</Note>}
      </Card>
      {slots.map((opts, slot) => (
        <Card key={slot} title={slot === slots.length - 1 ? "Tolerance band" : slot === slots.length - 2 ? "Multiplier band" : `Digit ${slot + 1}`}>
          <Chips>
            {opts.map((id) => (
              <Chip key={id} on={cur[slot] === id} onClick={() => set(slot, id)}>
                <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 999, background: hex(id), border: "1px solid rgba(0,0,0,.3)", marginRight: 6 }} />{id}
              </Chip>
            ))}
          </Chips>
        </Card>
      ))}
    </>
  );
}
