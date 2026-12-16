import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, Images } from "lucide-react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Note } from "../components/ToolUi";
import { setPendingFiles } from "../helpers/pendingFiles";

const MODES = [
  { id: "clean", label: "Clean notes", prompt: "These are photos of my handwritten or board notes. Turn them into clean, well-organised typed notes with headings and bullet points. Fix spelling, keep every formula exactly, and mark anything you could not read with [unclear]." },
  { id: "terms", label: "Notes + key terms", prompt: "These are photos of my notes. Turn them into clean typed notes with headings, then add a short list of key terms with one-line definitions, and a 5-line summary at the end. Keep every formula exactly and mark anything unreadable with [unclear]." },
  { id: "qa", label: "Notes + test questions", prompt: "These are photos of my notes. Turn them into clean typed notes with headings, then write 8 exam-style questions with short answers from them. Keep every formula exactly and mark anything unreadable with [unclear]." },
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
  const camRef = useRef<HTMLInputElement>(null);
  const picRef = useRef<HTMLInputElement>(null);

  const go = (list: FileList | null) => {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith("image/")).slice(0, 6);
    if (!files.length) return;
    setPendingFiles(files, MODES.find((m) => m.id === mode)!.prompt);
    navigate("/");
  };

  return (
    <>
      <Card title="What do you want back?">
        <Chips>{MODES.map((m) => <Chip key={m.id} on={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</Chip>)}</Chips>
      </Card>
      <Card title="Add your photos">
        <Btn primary onClick={() => camRef.current?.click()}><Camera size={16} /> Take a photo</Btn>
        <Btn onClick={() => picRef.current?.click()}><Images size={16} /> Choose photos (up to 6)</Btn>
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { go(e.target.files); e.target.value = ""; }} />
        <input ref={picRef} type="file" accept="image/*" multiple hidden onChange={(e) => { go(e.target.files); e.target.value = ""; }} />
        <Note>Smith opens with your photos attached and the request filled in. Tap send. Good light and a flat page give the best result.</Note>
      </Card>
      <Note>Tip: copy the finished notes into "My course notes", or drop them into Study mode to turn them into a quiz.</Note>
    </>
  );
}
