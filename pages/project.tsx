import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import { ToolPage } from "../components/ToolPage";
import { Bar, Btn, Card, Chip, Chips, Grow, Hero, IconBtn, Item, Big, Note } from "../components/ToolUi";
import { askSmith } from "../helpers/handoff";
import { useLocalState } from "../helpers/useLocalState";

type Status = "todo" | "writing" | "review" | "done";
type Chapter = { id: string; name: string; status: Status; due: string; words?: number };
type Task = { id: string; text: string; done: boolean };
type Project = { title: string; supervisor: string; defence: string; chapters: Chapter[]; tasks: Task[] };

const STATUS: { id: Status; label: string; weight: number }[] = [
  { id: "todo", label: "Not started", weight: 0 },
  { id: "writing", label: "Writing", weight: 0.4 },
  { id: "review", label: "With supervisor", weight: 0.8 },
  { id: "done", label: "Done", weight: 1 },
];
const uid = () => Math.random().toString(36).slice(2, 9);
const DEFAULT: Project = {
  title: "",
  supervisor: "",
  defence: "",
  chapters: ["Abstract", "Chapter 1: Introduction", "Chapter 2: Literature review", "Chapter 3: Methodology", "Chapter 4: Results and discussion", "Chapter 5: Conclusion and recommendations", "References", "Appendices"].map((name) => ({ id: uid(), name, status: "todo" as Status, due: "" })),
  tasks: [],
};
const clean = (r: unknown): Project => {
  const p = (r ?? {}) as Partial<Project>;
  return {
    title: String(p.title ?? "").slice(0, 160),
    supervisor: String(p.supervisor ?? "").slice(0, 60),
    defence: /^\d{4}-\d{2}-\d{2}$/.test(String(p.defence)) ? String(p.defence) : "",
    chapters: Array.isArray(p.chapters) && p.chapters.length
      ? p.chapters.slice(0, 20).map((c) => ({ id: String(c.id ?? uid()), name: String(c.name ?? "").slice(0, 80), words: Math.max(0, Math.min(100000, Math.floor(Number(c.words) || 0))), status: STATUS.some((s) => s.id === c.status) ? c.status : "todo", due: /^\d{4}-\d{2}-\d{2}$/.test(String(c.due)) ? c.due : "" }))
      : DEFAULT.chapters,
    tasks: Array.isArray(p.tasks) ? p.tasks.slice(0, 60).map((t) => ({ id: String(t.id ?? uid()), text: String(t.text ?? "").slice(0, 120), done: !!t.done })) : [],
  };
};
const daysTo = (d: string) => {
  if (!d) return null;
  const [y, m, day] = d.split("-").map(Number);
  const now = new Date();
  return Math.round((new Date(y, m - 1, day).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
};

export default function ProjectPage() {
  return (
    <ToolPage title="Project companion">
      <ProjectView />
    </ToolPage>
  );
}

function ProjectView() {
  const navigate = useNavigate();
  const [p, setP] = useLocalState<Project>("smith.project", DEFAULT, clean);
  const [task, setTask] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const percent = Math.round((p.chapters.reduce((n, c) => n + (STATUS.find((s) => s.id === c.status)?.weight ?? 0), 0) / Math.max(1, p.chapters.length)) * 100);
  const next = useMemo(
    () => p.chapters.filter((c) => c.status !== "done").sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999")).slice(0, 3),
    [p.chapters],
  );
  const left = daysTo(p.defence);
  const about = p.title ? `my final-year project "${p.title}"` : "my final-year project";
  const patchCh = (id: string, x: Partial<Chapter>) => setP((v) => ({ ...v, chapters: v.chapters.map((c) => (c.id === id ? { ...c, ...x } : c)) }));

  const totalWords = p.chapters.reduce((n, c) => n + (c.words ?? 0), 0);
  // Spreads the unfinished chapters evenly between today and one week before the defence date.
  const schedule = () => {
    if (left === null || left < 8) return;
    const open = p.chapters.filter((c) => c.status !== "done");
    if (!open.length) return;
    const span = left - 7;
    const start = new Date();
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const due = new Map(open.map((c, i) => [c.id, iso(new Date(start.getFullYear(), start.getMonth(), start.getDate() + Math.round(((i + 1) / open.length) * span)))]));
    setP((v) => ({ ...v, chapters: v.chapters.map((c) => (due.has(c.id) ? { ...c, due: due.get(c.id)! } : c)) }));
  };

  const help = (c: Chapter, kind: "outline" | "review" | "rubric") => {
    const draft = "\n\n[Paste your text here]";
    const text =
      kind === "outline"
        ? `Help me outline "${c.name}" for ${about}. Ask me two quick questions about my topic first, then give a clear section-by-section outline with what each part must say and roughly how long it should be.`
        : kind === "review"
          ? `Review my "${c.name}" for ${about} like a strict supervisor. Point out weak arguments, unclear sentences, missing evidence and structure problems, then give me a prioritised list of fixes.${draft}`
          : `Check my "${c.name}" for ${about} against what a university project marker usually looks for. Score each criterion out of 10 with a one-line reason, then tell me the three changes that would raise my mark most.${draft}`;
    askSmith(text, navigate);
  };

  return (
    <>
      <Hero>
        <div style={{ flex: 1 }}>
          <Big>{percent}%</Big>
          <span>{p.title || "Name your project below"}{left !== null && left >= 0 ? ` · defence in ${left} day${left === 1 ? "" : "s"}` : ""}</span>
        </div>
      </Hero>
      <Bar percent={percent} />

      <Card title="Your project">
        <input placeholder="Project title" value={p.title} maxLength={160} onChange={(e) => setP((v) => ({ ...v, title: e.target.value }))} />
        <input placeholder="Supervisor (optional)" value={p.supervisor} maxLength={60} onChange={(e) => setP((v) => ({ ...v, supervisor: e.target.value }))} />
        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: "0.85rem" }}>
          Defence or submission date
          <input type="date" value={p.defence} onChange={(e) => setP((v) => ({ ...v, defence: e.target.value }))} />
        </label>
      </Card>

      {next.length > 0 && (
        <Card title="Do these next">
          {next.map((c) => {
            const d = daysTo(c.due);
            return <Note key={c.id}>• {c.name}{d !== null ? (d < 0 ? ` (${-d} day${d === -1 ? "" : "s"} late)` : d === 0 ? " (due today)" : ` (due in ${d} day${d === 1 ? "" : "s"})`) : ""}</Note>;
          })}
        </Card>
      )}

      <Card title="Chapters">
        {totalWords > 0 && <Note>{totalWords.toLocaleString()} words written so far across all chapters.</Note>}
        {left !== null && left >= 8 && <Btn onClick={schedule}>Set due dates for me (finish 1 week before)</Btn>}
        {p.chapters.map((c) => (
          <div key={c.id} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "6px 0", borderTop: "1px solid var(--border)" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input value={c.name} maxLength={80} aria-label="Chapter name" onChange={(e) => patchCh(c.id, { name: e.target.value })} style={{ flex: 1, minWidth: 0, fontWeight: 700, border: "1px solid transparent", background: "transparent" }} />
              <IconBtn aria-label="Remove chapter" onClick={() => setP((v) => ({ ...v, chapters: v.chapters.filter((x) => x.id !== c.id) }))}><Trash2 size={15} /></IconBtn>
            </div>
            <Chips>{STATUS.map((s) => <Chip key={s.id} on={c.status === s.id} onClick={() => patchCh(c.id, { status: s.id })}>{s.label}</Chip>)}</Chips>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="number" inputMode="numeric" min={0} aria-label={`Words written in ${c.name}`} placeholder="Words written" value={c.words ? String(c.words) : ""} onChange={(e) => patchCh(c.id, { words: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
              <Note>words</Note>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="date" aria-label={`Due date for ${c.name}`} value={c.due} onChange={(e) => patchCh(c.id, { due: e.target.value })} />
              <Btn onClick={() => setOpen(open === c.id ? null : c.id)}>Ask Smith</Btn>
            </div>
            {open === c.id && (
              <Chips>
                <Chip onClick={() => help(c, "outline")}>Outline it</Chip>
                <Chip onClick={() => help(c, "review")}>Review my draft</Chip>
                <Chip onClick={() => help(c, "rubric")}>Mark it like a supervisor</Chip>
              </Chips>
            )}
          </div>
        ))}
        <Btn onClick={() => setP((v) => (v.chapters.length < 20 ? { ...v, chapters: [...v.chapters, { id: uid(), name: "New section", status: "todo", due: "" }] } : v))}><Plus size={15} /> Add a section</Btn>
      </Card>

      <Card title="Checklist">
        {p.tasks.map((t) => (
          <Item key={t.id}>
            <input type="checkbox" style={{ width: 20, flex: "none" }} checked={t.done} onChange={() => setP((v) => ({ ...v, tasks: v.tasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)) }))} />
            <Grow><span style={{ textDecoration: t.done ? "line-through" : undefined, opacity: t.done ? 0.6 : 1 }}>{t.text}</span></Grow>
            <IconBtn aria-label="Delete" onClick={() => setP((v) => ({ ...v, tasks: v.tasks.filter((x) => x.id !== t.id) }))}><Trash2 size={15} /></IconBtn>
          </Item>
        ))}
        <div style={{ display: "flex", gap: 8 }}>
          <input placeholder="e.g. Book meeting with supervisor" value={task} maxLength={120} onChange={(e) => setTask(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && task.trim()) { setP((v) => ({ ...v, tasks: [...v.tasks, { id: uid(), text: task.trim(), done: false }].slice(0, 60) })); setTask(""); } }} />
          <Btn disabled={!task.trim()} onClick={() => { setP((v) => ({ ...v, tasks: [...v.tasks, { id: uid(), text: task.trim(), done: false }].slice(0, 60) })); setTask(""); }}><Plus size={15} /></Btn>
        </div>
      </Card>

      <Btn onClick={() => askSmith(`Prepare me for my project defence on ${about}. Ask me to summarise my work in a few lines, then ask me the 8 hardest questions a panel is likely to ask, one at a time, and give feedback on each of my answers.`, navigate)}>Practise my defence with Smith</Btn>
      <Note>Saved on this device only.</Note>
    </>
  );
}
