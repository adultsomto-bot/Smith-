import { useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Grow, Item, Note, Row } from "../components/ToolUi";
import { useLocalState } from "../helpers/useLocalState";
import { cleanTasks, daysTo, dueText, KEY, sortTasks, type Task } from "../helpers/assignments";

export default function TasksPage() {
  return (
    <ToolPage title="Assignments">
      <Tasks />
    </ToolPage>
  );
}

const inp = { padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "inherit", font: "inherit", minWidth: 0 } as const;

function Tasks() {
  const [tasks, setTasks] = useLocalState<Task[]>(KEY, [], cleanTasks);
  const [title, setTitle] = useState("");
  const [course, setCourse] = useState("");
  const [due, setDue] = useState("");
  const [filter, setFilter] = useState<"all" | "soon" | "late">("all");
  const [editing, setEditing] = useState<string | null>(null);
  const sorted = sortTasks(tasks).filter((t) => {
    if (filter === "all") return true;
    const n = t.due ? daysTo(t.due) : null;
    if (t.done || n === null) return false;
    return filter === "late" ? n < 0 : n >= 0 && n <= 7;
  });
  const open = tasks.filter((t) => !t.done).length;

  const add = () => {
    if (!title.trim()) return;
    setTasks((p) => [...p, { id: Math.random().toString(36).slice(2, 9), title: title.trim(), course: course.trim().toUpperCase(), due, done: false }]);
    setTitle("");
  };

  return (
    <>
      <Card title="Add an assignment">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Lab report 3" maxLength={120} aria-label="Assignment" style={{ ...inp, width: "100%" }} onKeyDown={(e) => e.key === "Enter" && add()} />
        <Row>
          <Grow><input value={course} onChange={(e) => setCourse(e.target.value)} placeholder="Course (MEE 301)" maxLength={20} aria-label="Course" style={{ ...inp, width: "100%" }} /></Grow>
          <Grow><input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" style={{ ...inp, width: "100%" }} /></Grow>
        </Row>
        <Btn primary onClick={add} disabled={!title.trim()}>Add</Btn>
      </Card>
      <Card title={open ? `${open} still to do` : "Nothing waiting"}>
        <Chips>
          <Chip on={filter === "all"} onClick={() => setFilter("all")}>All</Chip>
          <Chip on={filter === "soon"} onClick={() => setFilter("soon")}>Due this week</Chip>
          <Chip on={filter === "late"} onClick={() => setFilter("late")}>Overdue</Chip>
        </Chips>
        {sorted.length === 0 && <Note>{tasks.length === 0 ? "Add your first assignment above. The ones due soon show on Smith's start screen." : "Nothing here."}</Note>}
        {sorted.map((t) => {
          const n = t.due ? daysTo(t.due) : null;
          const late = !t.done && n !== null && n < 0;
          return (
            <Item key={t.id}>
              <Row>
                <input type="checkbox" checked={t.done} aria-label={`Done: ${t.title}`} onChange={() => setTasks((p) => p.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))} />
                <Grow>
                  <div style={{ textDecoration: t.done ? "line-through" : "none", opacity: t.done ? 0.55 : 1 }}>
                    {editing === t.id ? (
                      <input autoFocus value={t.title} maxLength={120} onChange={(e) => setTasks((p) => p.map((x) => (x.id === t.id ? { ...x, title: e.target.value } : x)))} onBlur={() => setEditing(null)} onKeyDown={(e) => e.key === "Enter" && setEditing(null)} aria-label="Edit assignment" />
                    ) : (
                      <strong onClick={() => setEditing(t.id)} style={{ cursor: "text" }}>{t.star ? "⭐ " : ""}{t.title}</strong>
                    )}
                    <div style={{ fontSize: 12.5, color: late ? "#dc2626" : undefined }}>
                      {[t.course, n !== null ? dueText(n) : "no date"].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                </Grow>
                <Btn onClick={() => setTasks((p) => p.map((x) => (x.id === t.id ? { ...x, star: !x.star } : x)))} aria-label={t.star ? "Remove priority" : "Mark as priority"}>{t.star ? "★" : "☆"}</Btn>
                <Btn onClick={() => setTasks((p) => p.filter((x) => x.id !== t.id))} aria-label={`Delete ${t.title}`}>✕</Btn>
              </Row>
            </Item>
          );
        })}
        {tasks.some((t) => t.done) && <Btn onClick={() => setTasks((p) => p.filter((t) => !t.done))}>Clear finished</Btn>}
      </Card>
    </>
  );
}
