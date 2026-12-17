import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Note, Row } from "../components/ToolUi";
import { MarkdownContent } from "../components/MarkdownContent";
import { askSmith } from "../helpers/handoff";
import { toast } from "../helpers/toast";
import { useLocalState } from "../helpers/useLocalState";
import { postWrite } from "../endpoints/write_POST.schema";

const MODES = [
  { id: "proofread", name: "Fix mistakes", hint: "Spelling, grammar and punctuation only. Your words stay yours." },
  { id: "improve", name: "Make it better", hint: "Clearer and more academic, same meaning, with reasons for each change." },
  { id: "feedback", name: "Mark my work", hint: "A score out of 100 like a lecturer, what works, and what to fix first." },
  { id: "paraphrase", name: "Reword it", hint: "Say the same thing in different words. You still must cite the source." },
  { id: "summarise", name: "Summarise", hint: "A short summary with the key points." },
] as const;
const LEVELS = [["secondary school", "School"], ["university", "University"], ["professional", "Work"]] as const;
const field = { padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "inherit", font: "inherit", width: "100%", minWidth: 0 } as const;

export default function WritePage() {
  return (
    <ToolPage title="Writing coach">
      <Coach />
    </ToolPage>
  );
}

function Coach() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("feedback");
  const [level, setLevel] = useState<(typeof LEVELS)[number][0]>("university");
  const [text, setText] = useState("");
  const [brief, setBrief] = useState("");
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useLocalState<{ id: string; mode: string; at: number; text: string; out: string }[]>("smith.write.history", [], (r) => (Array.isArray(r) ? r.slice(0, 6) : []));
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  const run = async () => {
    if (busy) return;
    setBusy(true); setError(""); setOut("");
    try {
      const r = await postWrite({ mode, text, brief, level });
      setOut(r.markdown);
      setHistory((h) => [{ id: Math.random().toString(36).slice(2, 8), mode, at: Date.now(), text: text.slice(0, 7000), out: r.markdown }, ...h].slice(0, 6));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't check your writing.");
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(out); toast.success("Copied"); } catch { toast.error("Couldn't copy. Select the text and copy it."); }
  };

  return (
    <>
      <Card title="Your writing">
        <Note>Paste an essay, assignment, report or email. Smith checks it and shows you exactly what to fix. It never invents facts or references.</Note>
        <Chips>{MODES.map((m) => <Chip key={m.id} on={mode === m.id} onClick={() => setMode(m.id)}>{m.name}</Chip>)}</Chips>
        <Note>{MODES.find((m) => m.id === mode)?.hint}</Note>
        <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 7000))} rows={9} placeholder="Paste your text here (up to about 1,000 words)…" aria-label="Your text" style={{ ...field, resize: "vertical", lineHeight: 1.5 }} />
        <Note>{words} words</Note>
        <Chips>{LEVELS.map(([id, name]) => <Chip key={id} on={level === id} onClick={() => setLevel(id)}>{name}</Chip>)}</Chips>
        {(mode === "feedback" || mode === "improve") && (
          <textarea value={brief} onChange={(e) => setBrief(e.target.value.slice(0, 1500))} rows={3} placeholder="Optional: paste the assignment question or marking guide so Smith judges against it" aria-label="Assignment brief" style={{ ...field, resize: "vertical" }} />
        )}
        <Btn primary disabled={busy || text.trim().length < 20} onClick={() => void run()}>{busy ? "SMITH IS THINKING…" : "Check my writing"}</Btn>
        {error && <Note>{error}</Note>}
      </Card>
      {out && (
        <Card title="Smith's result">
          <MarkdownContent content={out} />
          <Row>
            <Btn onClick={() => void copy()}>Copy</Btn>
            {(() => {
              const m = out.match(/##\s*(?:Corrected text|Improved version|Paraphrased version)\s*\n([\s\S]*?)(?=\n##\s|$)/i);
              return m ? <Btn onClick={() => { setText(m[1].trim().slice(0, 7000)); setOut(""); window.scrollTo({ top: 0, behavior: "smooth" }); toast.success("Moved into the box above. Run another check on it."); }}>Use this version</Btn> : null;
            })()}
            <Btn onClick={() => askSmith(`I got this feedback on my writing:\n\n${out.slice(0, 2500)}\n\nHelp me act on it. Walk me through fixing the first problem step by step.`, navigate)}>Discuss with Smith</Btn>
          </Row>
        </Card>
      )}
      {history.length > 0 && (
        <Card title="Recent checks">
          {history.map((h) => (
            <Row key={h.id}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{MODES.find((m) => m.id === h.mode)?.name ?? h.mode}</div>
                <Note>{new Date(h.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {h.text.slice(0, 50)}…</Note>
              </div>
              <Btn onClick={() => { setText(h.text); setOut(h.out); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Open</Btn>
            </Row>
          ))}
          <Btn onClick={() => setHistory([])}>Clear history</Btn>
        </Card>
      )}
    </>
  );
}
