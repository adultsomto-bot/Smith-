import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, Images } from "lucide-react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Note } from "../components/ToolUi";
import { setPendingFiles } from "../helpers/pendingFiles";

const SUBJECTS = ["Maths", "Physics", "Chemistry", "Electrical", "Mechanics", "Statistics", "Other"];
const HOW = [
  { id: "steps", label: "Full working", text: "Solve it step by step. State the formula used, show every substitution with units, simplify clearly, and box the final answer." },
  { id: "hint", label: "Hint only", text: "Do not give the answer yet. Give me the first hint and the formula or idea I need, then let me try." },
  { id: "check", label: "Check my work", text: "Check my working below. Tell me the first line where I went wrong (if any), why it is wrong, and the correct way to continue." },
] as const;

export default function SolverPage() {
  return (
    <ToolPage title="Problem solver">
      <Solver />
    </ToolPage>
  );
}

function Solver() {
  const navigate = useNavigate();
  const [subject, setSubject] = useState("Maths");
  const [how, setHow] = useState<(typeof HOW)[number]["id"]>("steps");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [similar, setSimilar] = useState(true);
  const camRef = useRef<HTMLInputElement>(null);
  const picRef = useRef<HTMLInputElement>(null);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  const add = (list: FileList | null) => {
    const more = Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
    if (more.length) setFiles((f) => [...f, ...more].slice(0, 4));
  };
  const ready = text.trim().length > 2 || files.length > 0;
  const send = () => {
    const h = HOW.find((x) => x.id === how)!;
    const prompt = `${subject} problem${files.length ? " (see the photo)" : ""}. ${h.text}${similar && how !== "hint" ? " After the answer, give one similar practice problem for me to try, without the solution." : ""}${text.trim() ? `\n\n${text.trim()}` : ""}`;
    setPendingFiles(files, prompt);
    navigate("/");
  };
  return (
    <>
      <Card title="Subject">
        <Chips>{SUBJECTS.map((s) => <Chip key={s} on={subject === s} onClick={() => setSubject(s)}>{s}</Chip>)}</Chips>
      </Card>
      <Card title="What do you want?">
        <Chips>{HOW.map((h) => <Chip key={h.id} on={how === h.id} onClick={() => setHow(h.id)}>{h.label}</Chip>)}</Chips>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={similar} onChange={(e) => setSimilar(e.target.checked)} style={{ width: "auto" }} /> Give me a similar problem to practise</label>
      </Card>
      <Card title="The problem">
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={how === "check" ? "Paste the question and your working" : "Type the question, or add a photo of it"} aria-label="Problem" style={{ minHeight: 120 }} />
        {files.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
            {files.map((f, i) => (
              <button key={i} type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setFiles((l) => l.filter((_, k) => k !== i))} style={{ all: "unset", cursor: "pointer", position: "relative" }}>
                <img src={urls[i]} alt={`Photo ${i + 1}`} style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 10 }} />
              </button>
            ))}
          </div>
        )}
        <Btn onClick={() => camRef.current?.click()}><Camera size={16} /> Take a photo</Btn>
        <Btn onClick={() => picRef.current?.click()}><Images size={16} /> Choose photos</Btn>
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <input ref={picRef} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <Btn primary disabled={!ready} onClick={send}>Solve with Smith</Btn>
        <Note>Smith opens with your question ready. Press send there. Tap a photo to remove it.</Note>
      </Card>
    </>
  );
}
