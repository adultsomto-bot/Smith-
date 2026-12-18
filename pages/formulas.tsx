import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Card, Chip, Chips, Note } from "../components/ToolUi";
import { FORMULAS } from "../helpers/toolsData";

const CATS = ["All", ...Array.from(new Set(FORMULAS.map((f) => f.cat)))];

export default function FormulasPage() {
  return (
    <ToolPage title="Formula sheet">
      <Formulas />
    </ToolPage>
  );
}

function Formulas() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const needle = q.trim().toLowerCase();
  const list = FORMULAS.filter((f) => (cat === "All" || f.cat === cat) && (!needle || `${f.name} ${f.f} ${f.cat}`.toLowerCase().includes(needle)));
  return (
    <>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, e.g. torque, capacitor, Bernoulli" aria-label="Search formulas" />
      <Chips>{CATS.map((c) => <Chip key={c} on={cat === c} onClick={() => setCat(c)}>{c}</Chip>)}</Chips>
      <Card>
        {list.map((f) => (
          <button key={f.name} type="button" onClick={() => void navigator.clipboard?.writeText(`${f.name}: ${f.f}`)} style={{ all: "unset", cursor: "pointer", display: "block", padding: "8px 0", borderTop: "1px solid rgba(127,127,127,.2)" }}>
            <div style={{ fontSize: 12.5, opacity: 0.7 }}>{f.cat} · {f.name}</div>
            <div style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: 15, marginTop: 2, wordBreak: "break-word" }}>{f.f}</div>
          </button>
        ))}
        {list.length === 0 && <Note>Nothing matches. Ask Smith in the chat for any formula that is not here.</Note>}
      </Card>
      <Note>Tap a formula to copy it. Works offline.</Note>
    </>
  );
}
