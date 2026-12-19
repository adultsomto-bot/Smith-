import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Note } from "../components/ToolUi";
import { setPendingFiles } from "../helpers/pendingFiles";

const KINDS = [
  {
    id: "code", label: "Code or error", ph: "Paste your code and the error message (or what it does wrong)",
    lead: "Debug this. Tell me what the error means in plain words, find the real cause, and give the corrected code with only the lines changed explained. Then name one habit that would stop this mistake next time.",
  },
  {
    id: "arduino", label: "Arduino or ESP", ph: "Paste your sketch, the board (Uno, Nano, ESP32...), and what it does wrong",
    lead: "Check this Arduino/ESP code and wiring. Look for wrong pins, missing pinMode, blocking delay(), wrong baud rate, missing pull-ups, voltage or current problems and library mistakes. Give the corrected sketch and a wiring checklist.",
  },
  {
    id: "circuit", label: "Circuit", ph: "Describe your circuit: parts and values, how they connect, supply voltage, and what you expected vs what you see",
    lead: "Check this circuit. Verify it with the real formulas (Ohm's law, power ratings, voltage dividers, transistor biasing as relevant), calculate the values and power in each part, flag anything that will burn out or not work, and suggest the fix with part values.",
  },
  {
    id: "explain", label: "Explain this code", ph: "Paste the code you do not understand",
    lead: "Explain this code to a student, line by line in simple words: what it does overall, how the data flows, and what each tricky part means. End with 3 questions to test my understanding.",
  },
] as const;

export default function DebugPage() {
  return (
    <ToolPage title="Code and circuit helper">
      <Debug />
    </ToolPage>
  );
}

function Debug() {
  const navigate = useNavigate();
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("code");
  const [text, setText] = useState("");
  const k = KINDS.find((x) => x.id === kind)!;
  return (
    <>
      <Card title="What do you need?">
        <Chips>{KINDS.map((x) => <Chip key={x.id} on={kind === x.id} onClick={() => setKind(x.id)}>{x.label}</Chip>)}</Chips>
      </Card>
      <Card title="Paste it here">
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={k.ph} aria-label="Your code or circuit" style={{ minHeight: 220, fontFamily: kind === "circuit" ? undefined : "ui-monospace, Menlo, monospace", fontSize: 14 }} spellCheck={false} autoCapitalize="off" />
        <Btn primary disabled={text.trim().length < 5} onClick={() => { setPendingFiles([], `${k.lead}\n\n${text.trim()}`.slice(0, 12000)); navigate("/"); }}>Send to Smith</Btn>
        <Note>For a circuit diagram or a photo of your wiring, send the photo in the chat instead and say "check this circuit".</Note>
      </Card>
    </>
  );
}
