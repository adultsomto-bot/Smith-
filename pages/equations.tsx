import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Note, Row } from "../components/ToolUi";
import { askSmith } from "../helpers/handoff";
import { mathFacts } from "../helpers/mathCheck";

const MODES = [
  { id: "solve", label: "Solve", prefix: "", hint: "One equation (x^2 - 5x + 6 = 0) or a system, one equation per line (2x + y = 5, then x - y = 1)." },
  { id: "diff", label: "Differentiate", prefix: "differentiate ", hint: "A polynomial, e.g. 3x^3 + 2x^2 - 5" },
  { id: "int", label: "Integrate", prefix: "integrate ", hint: "A polynomial, e.g. 3x^2 + 2x" },
  { id: "calc", label: "Calculate", prefix: "calculate ", hint: "Arithmetic, e.g. (12 + 3) * 4 / 5 or sqrt(144) + 2^5" },
] as const;
const EXAMPLES: [string, string][] = [
  ["solve", "x^2 - 5x + 6 = 0"], ["solve", "3(x + 1) = 2x - 4"], ["solve", "x^3 - 6x^2 + 11x - 6 = 0"],
  ["solve", "2x + y = 5\nx - y = 1"], ["diff", "x^3 + 2x^2 - 5"], ["int", "3x^2 + 2x"],
];
const field = { padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "inherit", font: "inherit", width: "100%", minWidth: 0, boxSizing: "border-box" } as const;

export default function EquationsPage() {
  return (
    <ToolPage title="Equation solver">
      <Solver />
    </ToolPage>
  );
}

function Solver() {
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("solve");
  const [text, setText] = useState("");
  const [out, setOut] = useState<string | null>(null);
  const navigate = useNavigate();
  const m = MODES.find((x) => x.id === mode)!;
  const go = () => {
    const input = text.trim();
    if (!input) return;
    const lines = mode === "solve" ? input : m.prefix + input;
    setOut(mathFacts(lines) || "");
  };
  return (
    <>
      <Card title="Type your maths">
        <Chips>{MODES.map((x) => <Chip key={x.id} on={mode === x.id} onClick={() => { setMode(x.id); setOut(null); }}>{x.label}</Chip>)}</Chips>
        <textarea value={text} onChange={(e) => { setText(e.target.value); setOut(null); }} rows={mode === "solve" ? 4 : 2} placeholder={m.hint} aria-label="Maths" style={field} />
        <Note>Use ^ for powers, * for times, / for divide. Works with no internet and no data.</Note>
        <Row><Btn onClick={go}>Work it out</Btn><Btn onClick={() => { setText(""); setOut(null); }}>Clear</Btn></Row>
        <Chips>{EXAMPLES.map(([id, e]) => <Chip key={e} on={false} onClick={() => { setMode(id as typeof mode); setText(e); setOut(null); }}>{e.replace("\n", " ; ")}</Chip>)}</Chips>
      </Card>
      {out !== null && (
        <Card title="Result">
          {out ? (
            <>
              {out.split("\n").map((l, i) => <div key={i} style={{ overflowWrap: "anywhere", fontWeight: 600 }}>{l}</div>)}
              <Note>Calculated exactly with fractions, so there are no rounding slips.</Note>
              <Btn onClick={() => askSmith(`Solve this step by step and explain each line so I can learn the method, then check the answer by substitution: ${(mode === "solve" ? "" : m.prefix) + text.trim()}`, navigate)}>Show me the steps (Smith)</Btn>
            </>
          ) : (
            <>
              <Note>This solver could not read that, or it is too advanced for it (word problems, trig, proofs). Smith can do those.</Note>
              <Btn onClick={() => askSmith(`Please help me with this maths question, step by step: ${text.trim()}`, navigate)}>Ask Smith</Btn>
            </>
          )}
        </Card>
      )}
    </>
  );
}
