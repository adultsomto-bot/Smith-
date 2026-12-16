import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { FileUp, Plus, Trash2 } from "lucide-react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Grow, IconBtn, Item, Note as Hint } from "../components/ToolUi";
import { askSmith } from "../helpers/handoff";
import { isOfficeFile, officeText } from "../helpers/officeText";
import { search, type Note } from "../helpers/noteSearch";
import { useLocalState } from "../helpers/useLocalState";
import { toast } from "../helpers/toast";

type Course = { id: string; name: string; notes: Note[] };
const uid = () => Math.random().toString(36).slice(2, 9);
const MAX_TOTAL = 1_500_000;
const clean = (r: unknown): Course[] =>
  Array.isArray(r)
    ? r.slice(0, 20).map((c: Partial<Course>) => ({
        id: String(c.id ?? uid()),
        name: String(c.name ?? "Course").slice(0, 60),
        notes: Array.isArray(c.notes) ? c.notes.slice(0, 40).map((n) => ({ id: String(n.id ?? uid()), title: String(n.title ?? "Notes").slice(0, 80), text: String(n.text ?? "").slice(0, 80_000) })) : [],
      }))
    : [];

export default function NotesPage() {
  return (
    <ToolPage title="My course notes">
      <Notes />
    </ToolPage>
  );
}

function Notes() {
  const navigate = useNavigate();
  const [courses, setCourses] = useLocalState<Course[]>("smith.courses", [], clean);
  const [sel, setSel] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");

  const course = courses.find((c) => c.id === sel) ?? courses[0] ?? null;
  const total = courses.reduce((n, c) => n + c.notes.reduce((m, x) => m + x.text.length, 0), 0);
  const patch = (id: string, f: (c: Course) => Course) => setCourses((l) => l.map((c) => (c.id === id ? f(c) : c)));

  const addNote = (t: string, body: string) => {
    if (!course) return;
    if (total + body.length > MAX_TOTAL) {
      toast.error("You've saved a lot of notes. Delete some old ones first.");
      return;
    }
    patch(course.id, (c) => ({ ...c, notes: [{ id: uid(), title: t.trim() || "Notes", text: body.trim().slice(0, 80_000) }, ...c.notes].slice(0, 40) }));
    toast.success("Saved.");
  };

  const importFile = async (file: File) => {
    try {
      let body = "";
      if (isOfficeFile(file)) body = await officeText(file);
      else if (/\.(txt|md)$/i.test(file.name) || file.type.startsWith("text/")) body = await file.text();
      else {
        toast.error("Use a Word, PowerPoint or text file. For a PDF, paste the text, or use Study mode.");
        return;
      }
      if (body.trim().length < 20) throw new Error("empty");
      addNote(file.name.replace(/\.[^.]+$/, ""), body);
    } catch {
      toast.error("Couldn't read any text in that file.");
    }
  };

  const ask = () => {
    if (!course || !q.trim()) return;
    const hits = search(course.notes, q);
    if (hits.length === 0) {
      toast.error("Nothing in these notes matches that. Try other words, or add more notes.");
      return;
    }
    const block = hits.map((h, i) => `[${i + 1}] (${h.title})\n${h.text}`).join("\n\n");
    askSmith(`Answer my question using ONLY the notes below from my course "${course.name}". Quote or point to the note numbers you used. If the notes don't fully answer it, say exactly what is missing instead of guessing.\n\nMy question: ${q.trim()}\n\nMy notes:\n${block}`, navigate);
  };

  return (
    <>
      <Card title="My courses">
        <Chips>
          {courses.map((c) => <Chip key={c.id} on={course?.id === c.id} onClick={() => setSel(c.id)}>{c.name}</Chip>)}
        </Chips>
        <div style={{ display: "flex", gap: 8 }}>
          <input placeholder="Add a course, e.g. MTH 201" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          <Btn disabled={!name.trim()} onClick={() => { const id = uid(); setCourses((l) => [...l, { id, name: name.trim(), notes: [] }].slice(0, 20)); setSel(id); setName(""); }}><Plus size={15} /></Btn>
        </div>
      </Card>

      {course && (
        <>
          <Card title={`Ask ${course.name}`}>
            <input placeholder="Ask a question about these notes" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ask()} />
            <Btn primary disabled={!q.trim() || course.notes.length === 0} onClick={ask}>Ask Smith from my notes</Btn>
            <Hint>Smith gets only the matching parts of your notes, so answers stay on your material. Search runs on your phone.</Hint>
          </Card>

          <Card title="Add notes">
            <input placeholder="Title (e.g. Week 3: Thermodynamics)" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
            <textarea placeholder="Paste your notes here" value={text} onChange={(e) => setText(e.target.value)} />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Btn primary disabled={text.trim().length < 20} onClick={() => { addNote(title, text); setTitle(""); setText(""); }}>Save notes</Btn>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "10px 14px", border: "1px solid var(--border)", borderRadius: 12, cursor: "pointer" }}>
                <FileUp size={15} /> Import Word / PowerPoint / text
                <input type="file" accept=".docx,.pptx,.txt,.md,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importFile(f); }} />
              </label>
            </div>
          </Card>

          <Card title={`Saved notes (${course.notes.length})`}>
            {course.notes.length === 0 && <Hint>Nothing saved for this course yet.</Hint>}
            {course.notes.map((n) => (
              <Item key={n.id}>
                <Grow><div style={{ fontWeight: 600 }}>{n.title}</div><Hint>{n.text.length.toLocaleString()} characters</Hint></Grow>
                <IconBtn aria-label="Delete notes" onClick={() => patch(course.id, (c) => ({ ...c, notes: c.notes.filter((x) => x.id !== n.id) }))}><Trash2 size={15} /></IconBtn>
              </Item>
            ))}
            <Btn onClick={() => { if (window.confirm(`Delete the course "${course.name}" and all its notes?`)) { setCourses((l) => l.filter((c) => c.id !== course.id)); setSel(null); } }}>Delete this course</Btn>
          </Card>
        </>
      )}
      <Hint>Saved on this device only (up to about 1.5 MB of text).</Hint>
    </>
  );
}
