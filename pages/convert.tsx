import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Big, Btn, Card, Chip, Chips, Row, Grow } from "../components/ToolUi";
import { convert, fmt, GROUPS } from "../helpers/units";

const sel = { padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "inherit", font: "inherit", width: "100%", minWidth: 0 } as const;

export default function ConvertPage() {
  return (
    <ToolPage title="Unit converter">
      <Converter />
    </ToolPage>
  );
}

function Converter() {
  const [group, setGroup] = useState("length");
  const units = GROUPS[group].units;
  const [from, setFrom] = useState(units[0].id);
  const [to, setTo] = useState(units[1].id);
  const [text, setText] = useState("1");
  const pick = (g: string) => { setGroup(g); setFrom(GROUPS[g].units[0].id); setTo(GROUPS[g].units[1].id); };
  const v = text.trim() === "" ? NaN : Number(text);
  return (
    <Card title="Convert">
      <Chips>
        {Object.entries(GROUPS).map(([id, g]) => <Chip key={id} on={group === id} onClick={() => pick(id)}>{g.name}</Chip>)}
      </Chips>
      <input value={text} onChange={(e) => setText(e.target.value)} inputMode="decimal" aria-label="Value" style={sel} />
      <Row>
        <Grow><select value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" style={sel}>{units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}</select></Grow>
        <Btn onClick={() => { setFrom(to); setTo(from); }} aria-label="Swap">⇄</Btn>
        <Grow><select value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" style={sel}>{units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}</select></Grow>
      </Row>
      <Big>{fmt(convert(group, from, to, v))}</Big>
      <Btn onClick={() => { void navigator.clipboard?.writeText(fmt(convert(group, from, to, v))); }}>Copy result</Btn>
      {Number.isFinite(v) && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "4px 12px", fontSize: 14, borderTop: "1px solid rgba(127,127,127,.25)", paddingTop: 10 }}>
          {units.filter((u) => u.id !== from).map((u) => (
            <div key={u.id} style={{ display: "contents" }}>
              <span style={{ opacity: 0.75 }}>{u.label}</span>
              <strong style={{ fontVariantNumeric: "tabular-nums", textAlign: "right" }}>{fmt(convert(group, from, u.id, v))}</strong>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
