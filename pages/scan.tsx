import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, Images } from "lucide-react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Note } from "../components/ToolUi";
import { setPendingFiles } from "../helpers/pendingFiles";

const MODES = [
  { id: "clean", label: "Clean notes", prompt: "These are photos of my handwritten or board notes. Turn them into clean, well-organised typed notes with headings and bullet points. Fix spelling, keep every formula exactly, and mark anything you could not read with [unclear]." },
  { id: "terms", label: "Notes + key terms", prompt: "These are photos of my notes. Turn them into clean typed notes with headings, then add a short list of key terms with one-line definitions, and a 5-line summary at the end. Keep every formula exactly and mark anything unreadable with [unclear]." },
  { id: "qa", label: "Notes + test questions", prompt: "These are photos of my notes. Turn them into clean typed notes with headings, then write 8 exam-style questions with short answers from them. Keep every formula exactly and mark anything unreadable with [unclear]." },
  { id: "solve", label: "Solve the questions", prompt: "These are photos of questions or a past paper. Solve every question step by step, showing the working and the final answer clearly. If a question is unclear or cut off, say so instead of guessing. Number the answers to match the questions." },
  { id: "summary", label: "Summarise the page", prompt: "These are photos of pages from my book or handout. Give me a short summary with the key points, then list the important terms and what they mean." },
  { id: "exact", label: "Type it out exactly", prompt: "Transcribe everything in these photos exactly as written, in order, without changing or summarising anything. Mark anything you could not read with [unclear]." },
] as const;

export default function ScanPage() {
  return (
    <ToolPage title="Scan to notes">
      <Scan />
    </ToolPage>
  );
}

function Scan() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("clean");
  const [files, setFiles] = useState<File[]>([]);
  const camRef = useRef<HTMLInputElement>(null);
  const picRef = useRef<HTMLInputElement>(null);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const add = (list: FileList | null) => {
    const more = Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
    if (!more.length) return;
    setFiles((f) => [...f, ...more].slice(0, 6));
  };
  const move = (i: number, d: number) => setFiles((f) => { const j = i + d; if (j < 0 || j >= f.length) return f; const c = [...f]; [c[i], c[j]] = [c[j], c[i]]; return c; });
  const send = () => {
    if (!files.length) return;
    setPendingFiles(files, MODES.find((m) => m.id === mode)!.prompt);
    navigate("/");
  };

  return (
    <>
      <Card title="What do you want back?">
        <Chips>{MODES.map((m) => <Chip key={m.id} on={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</Chip>)}</Chips>
      </Card>
      <Card title={files.length ? `Your pages (${files.length} of 6)` : "Add your photos"}>
        {files.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {files.map((f, i) => (
              <div key={i} style={{ position: "relative", borderRadius: 10, overflow: "hidden", border: "1px solid rgba(127,127,127,.3)" }}>
                <img src={urls[i]} alt={`Page ${i + 1}`} style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", display: "block" }} />
                <span style={{ position: "absolute", left: 4, top: 4, background: "rgba(0,0,0,.65)", color: "#fff", borderRadius: 6, padding: "1px 6px", fontSize: 12 }}>{i + 1}</span>
                <div style={{ position: "absolute", right: 2, top: 2, display: "flex", gap: 2 }}>
                  {i > 0 && <button type="button" aria-label="Move earlier" onClick={() => move(i, -1)} style={tiny}>←</button>}
                  {i < files.length - 1 && <button type="button" aria-label="Move later" onClick={() => move(i, 1)} style={tiny}>→</button>}
                  <button type="button" aria-label="Remove" onClick={() => setFiles((l) => l.filter((_, k) => k !== i))} style={tiny}>✕</button>
                </div>
              </div>
            ))}
          </div>
        )}
        <Btn primary={files.length === 0} onClick={() => camRef.current?.click()}><Camera size={16} /> Take a photo</Btn>
        <Btn onClick={() => picRef.current?.click()}><Images size={16} /> Choose photos (up to 6)</Btn>
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <input ref={picRef} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        {files.length > 0 && <Btn primary onClick={send}>Send {files.length} page{files.length === 1 ? "" : "s"} to Smith</Btn>}
        <Note>Check the pages are in order and readable, then send. Good light and a flat page give the best result.</Note>
      </Card>
      <Note>Tip: copy the finished notes into "My course notes", or drop them into Study mode to turn them into a quiz.</Note>
    </>
  );
}

const tiny = { width: 24, height: 24, borderRadius: 6, border: 0, background: "rgba(0,0,0,.65)", color: "#fff", fontSize: 12, cursor: "pointer" } as const;
