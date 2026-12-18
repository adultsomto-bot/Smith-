import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Note } from "../components/ToolUi";
import { parseBase } from "../helpers/toolkit";

const BASES = [{ b: 2 as const, n: "Binary" }, { b: 8 as const, n: "Octal" }, { b: 10 as const, n: "Decimal" }, { b: 16 as const, n: "Hexadecimal" }];

export default function BasesPage() {
  return (
    <ToolPage title="Number bases">
      <Conv />
    </ToolPage>
  );
}

function Conv() {
  const [base, setBase] = useState<2 | 8 | 10 | 16>(10);
  const [text, setText] = useState("255");
  const v = text.trim() ? parseBase(text, base) : null;
  return (
    <Card title="Convert between binary, octal, decimal and hex">
      <Chips>{BASES.map((x) => <Chip key={x.b} on={base === x.b} onClick={() => setBase(x.b)}>{x.n}</Chip>)}</Chips>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Type a ${BASES.find((x) => x.b === base)!.n.toLowerCase()} number`} autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-label="Number" />
      {text.trim() && v === null && <Note>That is not a valid {BASES.find((x) => x.b === base)!.n.toLowerCase()} number.</Note>}
      {v !== null && (
        <>
          {BASES.map((x) => {
            const s = v.toString(x.b).toUpperCase();
            return (
              <div key={x.b} style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
                <span style={{ opacity: 0.7 }}>{x.n}</span>
                <strong style={{ fontFamily: "monospace", wordBreak: "break-all", textAlign: "right" }}>{x.b === 2 ? s.replace(/(?=(\d{4})+$)/g, " ").trim() : s}</strong>
                <Btn onClick={() => void navigator.clipboard?.writeText(s)} aria-label={`Copy ${x.n}`}>Copy</Btn>
              </div>
            );
          })}
          <Note>Bits needed: {v === 0n ? 1 : v.toString(2).length}. ASCII: {v >= 32n && v < 127n ? `"${String.fromCharCode(Number(v))}"` : "not a printable character"}.</Note>
        </>
      )}
    </Card>
  );
}
