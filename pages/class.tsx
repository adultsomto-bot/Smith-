import { useCallback, useEffect, useState } from "react";
import { ToolPage } from "../components/ToolPage";
import { Btn, Card, Chip, Chips, Note, Row } from "../components/ToolUi";
import { postClass, type ClassPost, type ClassRow, type ClassView } from "../endpoints/class_POST.schema";
import { toast } from "../helpers/toast";

const field = { padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "inherit", font: "inherit", width: "100%", minWidth: 0, boxSizing: "border-box" } as const;
const KINDS: { id: ClassPost["kind"]; label: string }[] = [{ id: "note", label: "Note" }, { id: "deadline", label: "Deadline" }, { id: "question", label: "Question" }, { id: "link", label: "Link" }];

export default function ClassPage() {
  return (
    <ToolPage title="Class board">
      <Class />
    </ToolPage>
  );
}

function Class() {
  const [list, setList] = useState<ClassRow[] | null>(null);
  const [open, setOpen] = useState<ClassView | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [kind, setKind] = useState<ClassPost["kind"]>("note");
  const [text, setText] = useState("");
  const [due, setDue] = useState("");

  const run = async <T,>(f: () => Promise<T>): Promise<T | null> => {
    setErr("");
    try { return await f(); } catch (e) { setErr(e instanceof Error ? e.message : "That didn't work."); return null; }
  };
  const load = useCallback(() => run(async () => setList((await postClass<{ items: ClassRow[] }>({ op: "mine" })).items)), []);
  const view = (c: string) => run(async () => setOpen(await postClass<ClassView>({ op: "open", code: c })));
  useEffect(() => { void load(); }, [load]);

  if (open) {
    const deadlines = open.posts.filter((p) => p.kind === "deadline" && p.due).sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));
    return (
      <>
        <Card title={open.name}>
          <Row><Btn onClick={() => { setOpen(null); void load(); }}>← My classes</Btn><Btn onClick={() => view(open.code)}>Refresh</Btn></Row>
          <Note>Join code: <b>{open.code}</b> · {open.members.length} {open.members.length === 1 ? "person" : "people"}. Share the code with course mates. Only first names are shown.</Note>
          <Row>
            <Btn onClick={() => { void navigator.clipboard?.writeText(open.code); toast.success("Code copied"); }}>Copy code</Btn>
            <Btn onClick={async () => { if (window.confirm("Leave this class?")) { await run(() => postClass({ op: "leave", code: open.code })); setOpen(null); void load(); } }}>Leave</Btn>
          </Row>
        </Card>
        <Card title="Post to the class">
          <Chips>{KINDS.map((k) => <Chip key={k.id} on={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</Chip>)}</Chips>
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={600} rows={3} placeholder="Write something useful for the class" aria-label="Post" style={field} />
          {kind === "deadline" && <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" style={field} />}
          <Btn onClick={async () => {
            if (!text.trim()) return;
            const ok = await run(() => postClass({ op: "post", code: open.code, kind, text, due: due || undefined }));
            if (ok) { setText(""); setDue(""); void view(open.code); }
          }}>Post</Btn>
          {err && <Note>{err}</Note>}
        </Card>
        {deadlines.length > 0 && (
          <Card title="Coming up">
            {deadlines.map((p) => <Note key={p.id}><b>{p.due}</b> · {p.text}</Note>)}
          </Card>
        )}
        <Card title="Board">
          {open.posts.length === 0 && <Note>Nothing posted yet. Be the first.</Note>}
          {open.posts.map((p) => (
            <div key={p.id} style={{ padding: "8px 0", borderTop: "1px solid rgba(127,127,127,.2)", overflowWrap: "anywhere" }}>
              <div style={{ fontSize: 12, opacity: 0.65 }}>{p.by} · {p.kind}{p.due ? ` · due ${p.due}` : ""} · {new Date(p.at).toLocaleDateString()}</div>
              <div style={{ whiteSpace: "pre-wrap" }}>{p.text}</div>
              {(p.mine || open.owner) && <Btn onClick={async () => { await run(() => postClass({ op: "unpost", code: open.code, id: p.id })); void view(open.code); }}>Delete</Btn>}
            </div>
          ))}
        </Card>
      </>
    );
  }

  return (
    <>
      <Card title="My classes">
        {list === null && !err && <Note>Loading…</Note>}
        {list?.length === 0 && <Note>You are not in any class yet. Make one, or join with a code from a course mate.</Note>}
        {list?.map((c) => (
          <Row key={c.code}><Btn onClick={() => view(c.code)}>{c.name}</Btn><Note>{c.members} {c.members === 1 ? "person" : "people"}{c.mine ? " · yours" : ""}</Note></Row>
        ))}
        {err && <Note>{err}</Note>}
      </Card>
      <Card title="Join a class">
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={12} placeholder="Class code, e.g. K7M2QX" aria-label="Class code" style={field} />
        <Btn onClick={async () => { const r = await run(() => postClass<{ code: string }>({ op: "join", code })); if (r) { setCode(""); void view(r.code); } }}>Join</Btn>
      </Card>
      <Card title="Make a class">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. EEE 301 Circuit Theory" aria-label="Class name" style={field} />
        <Btn onClick={async () => { const r = await run(() => postClass<{ code: string }>({ op: "create", name })); if (r) { setName(""); void view(r.code); } }}>Make class</Btn>
      </Card>
    </>
  );
}
