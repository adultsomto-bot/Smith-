import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ToolPage } from "../components/ToolPage";
import { Bar, Btn, Card, Chip, Chips, Grow, Item, Note, Row } from "../components/ToolUi";
import { CourseReview } from "../components/CourseReview";
import { LessonTutor } from "../components/LessonTutor";
import { MarkdownContent } from "../components/MarkdownContent";
import { askSmith } from "../helpers/handoff";
import { useLocalState } from "../helpers/useLocalState";
import { toast } from "../helpers/toast";
import { buildPdfBytes } from "../helpers/pdfBuilder";
import { cleanCourses, COURSES_KEY, nextLesson, progress, type Course, type Fig } from "../helpers/courses";
import { postCourseShare } from "../endpoints/share/course_POST.schema";
import { postLesson, postOutline, LANGS, LEVELS } from "../endpoints/masterclass_POST.schema";

const LEVEL_NAMES: Record<(typeof LEVELS)[number], string> = { beginner: "Beginner", school: "School / JAMB", university: "University", advanced: "Advanced" };
const IDEAS = ["Newton's laws of motion", "Organic chemistry basics", "Integration (calculus)", "Python for beginners", "Basic economics", "How the heart works", "Thermodynamics", "Essay writing"];
const field = { padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "inherit", font: "inherit", width: "100%", minWidth: 0 } as const;

export default function TeachMePage() {
  return (
    <ToolPage title="Teach Me">
      <TeachMe />
    </ToolPage>
  );
}

function Figure({ fig }: { fig: Fig }) {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  return (
    <figure style={{ margin: "14px 0", padding: 8, borderRadius: 12, border: "1px solid rgba(127,127,127,.25)", background: "rgba(127,127,127,.06)" }}>
      <a href={fig.page} target="_blank" rel="noopener noreferrer">
        <img src={fig.url} alt={fig.caption || fig.term} loading="lazy" referrerPolicy="no-referrer" onError={() => setOk(false)} style={{ width: "100%", maxHeight: 360, objectFit: "contain", borderRadius: 8, display: "block", background: "#fff" }} />
      </a>
      <figcaption style={{ marginTop: 8, fontSize: 14 }}><strong>{fig.term}</strong></figcaption>
      <div style={{ marginTop: 4, fontSize: 11.5, opacity: 0.65 }}>{fig.credit}</div>
    </figure>
  );
}

/** The lesson text with each reference picture placed right where the teacher mentioned it. */
function LessonBody({ md, figs }: { md: string; figs: Fig[] }) {
  const parts = md.split(/\[\[FIG:(\d+)\]\]/);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (figs[Number(part)] ? <Figure key={i} fig={figs[Number(part)]} /> : null) : part.trim() ? <MarkdownContent key={i} content={part} /> : null,
      )}
    </>
  );
}

function TeachMe() {
  const navigate = useNavigate();
  const [courses, setCourses] = useLocalState<Course[]>(COURSES_KEY, [], cleanCourses);
  const [openId, setOpenId] = useState<string | null>(null);
  const [lessonIdx, setLessonIdx] = useState<number | null>(null);
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState<(typeof LEVELS)[number]>("school");
  const [depth, setDepth] = useState<"quick" | "full">("full");
  const [language, setLanguage] = useState<(typeof LANGS)[number]>("auto");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const course = courses.find((c) => c.id === openId) ?? null;
  const patch = (id: string, fn: (c: Course) => Course) => setCourses((p) => p.map((c) => (c.id === id ? fn(c) : c)));

  const build = async () => {
    if (topic.trim().length < 2 || busy) return;
    setBusy("Smith is planning your course…");
    setError("");
    try {
      const o = await postOutline({ topic: topic.trim(), level, language, depth, notes: notes.trim() || undefined });
      const c: Course = { id: Math.random().toString(36).slice(2, 10), topic: topic.trim(), level, language, title: o.title, summary: o.summary, lessons: o.lessons, createdAt: Date.now(), notes: notes.trim() || undefined };
      setCourses((p) => [c, ...p].slice(0, 8));
      setOpenId(c.id);
      setTopic("");
      setNotes("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't build the course.");
    } finally {
      setBusy(null);
    }
  };

  const openLesson = async (c: Course, i: number) => {
    setOpenId(c.id);
    setLessonIdx(i);
    setError("");
    if (c.lessons[i].md || busy) return;
    setBusy(`Smith is writing lesson ${i + 1}…`);
    try {
      const { markdown, figs } = await postLesson({ topic: c.topic, level: c.level as (typeof LEVELS)[number], language: c.language as (typeof LANGS)[number], outline: c.lessons.map((l) => l.title), index: i, notes: c.notes });
      patch(c.id, (x) => ({ ...x, lessons: x.lessons.map((l, k) => (k === i ? { ...l, md: markdown, figs } : l)) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't write the lesson.");
    } finally {
      setBusy(null);
    }
  };

  const share = async (c: Course) => {
    try {
      const { code } = await postCourseShare<{ code: string }>({ op: "create", course: c });
      const url = `${window.location.origin}/course-shared?c=${code}`;
      if (navigator.share) { try { await navigator.share({ title: c.title, url }); return; } catch { /* cancelled */ } }
      await navigator.clipboard?.writeText(url).catch(() => {});
      toast.success("Link copied. Friends can save their own copy.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't make a link.");
    }
  };

  const remove = (id: string) => {
    if (!window.confirm("Delete this course and its saved lessons?")) return;
    setCourses((p) => p.filter((c) => c.id !== id));
    if (openId === id) { setOpenId(null); setLessonIdx(null); }
  };

  // ---- A single lesson
  if (course && lessonIdx !== null) {
    const l = course.lessons[lessonIdx];
    const last = lessonIdx === course.lessons.length - 1;
    return (
      <>
        <Card title={`Lesson ${lessonIdx + 1} of ${course.lessons.length}: ${l.title}`}>
          <Row>
            <Btn onClick={() => { setLessonIdx(null); setError(""); }}>← Course</Btn>
            {l.md && <Btn onClick={() => patch(course.id, (x) => ({ ...x, lessons: x.lessons.map((y, k) => (k === lessonIdx ? { ...y, md: undefined, figs: undefined } : y)) }))} title="Write this lesson again">Rewrite</Btn>}
          </Row>
          {busy && <Note>{busy.toUpperCase().includes("WRITING") ? "SMITH IS THINKING… a full lesson takes about 20 to 40 seconds." : busy}</Note>}
          {error && (
            <>
              <Note>{error}</Note>
              <Btn primary onClick={() => void openLesson(course, lessonIdx)}>Try again</Btn>
            </>
          )}
          {l.md && <LessonBody md={l.md} figs={l.figs ?? []} />}
        </Card>
        {l.md && <LessonTutor course={course} lesson={l} index={lessonIdx} update={(fn) => patch(course.id, (x) => ({ ...x, lessons: x.lessons.map((y, k) => (k === lessonIdx ? fn(y) : y)) }))} />}
        {l.md && (
          <Card>
            <Btn primary onClick={() => {
              patch(course.id, (x) => ({ ...x, lessons: x.lessons.map((y, k) => (k === lessonIdx ? { ...y, done: true } : y)) }));
              if (last) { setLessonIdx(null); toast.success("Course finished. Well done!"); } else void openLesson(course, lessonIdx + 1);
            }}>{last ? "Finish course" : "Done. Next lesson →"}</Btn>
            <Btn onClick={() => askSmith(`I'm learning "${course.topic}" (lesson ${lessonIdx + 1}: ${l.title}). I didn't fully understand part of it. Please explain it again in a different way with a new example, then ask me one question to check I got it.`, navigate)}>I'm stuck. Ask Smith</Btn>
            <Btn onClick={() => {
              const bytes = buildPdfBytes(`${course.title}: ${l.title}`, l.md ?? "");
              const a = document.createElement("a");
              a.href = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
              a.download = `${l.title.replace(/[^\w ]+/g, "").trim().slice(0, 40) || "lesson"}.pdf`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 4000);
            }}>Download PDF</Btn>
          </Card>
        )}
      </>
    );
  }

  // ---- Course outline
  if (course) {
    const n = nextLesson(course);
    return (
      <>
      <Card title={course.title}>
        <Row><Btn onClick={() => { setOpenId(null); setError(""); }}>← My courses</Btn><Btn onClick={() => share(course)}>Share</Btn><Btn onClick={() => remove(course.id)}>Delete</Btn></Row>
        <Note>{course.summary}</Note>
        <Bar percent={progress(course)} />
        <Note>{progress(course)}% done · {LEVEL_NAMES[course.level as (typeof LEVELS)[number]] ?? course.level}</Note>
        {n !== null && <Btn primary disabled={!!busy} onClick={() => void openLesson(course, n)}>{progress(course) === 0 ? "Start lesson 1" : `Continue with lesson ${n + 1}`}</Btn>}
        {error && <Note>{error}</Note>}
        {course.lessons.map((l, i) => (
          <Item key={i}>
            <Row>
              <Grow>
                <strong>{l.done ? "✓ " : ""}{i + 1}. {l.title}</strong>
                <div style={{ fontSize: 12.5, opacity: 0.75 }}>{l.goal}{l.md ? " · saved" : ""}{l.best !== undefined ? ` · quiz ${l.best}%` : ""}</div>
              </Grow>
              <Btn disabled={!!busy} onClick={() => void openLesson(course, i)}>{l.md ? "Read" : "Open"}</Btn>
            </Row>
          </Item>
        ))}
      </Card>
      <CourseReview course={course} update={(fn) => patch(course.id, fn)} />
      </>
    );
  }

  // ---- Home
  return (
    <>
      <Card title="What do you want to learn?">
        <Note>Type any topic, from any subject. Smith plans a course, then teaches each lesson in depth with real reference pictures, worked examples, common mistakes and practice questions.</Note>
        <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Integration by parts, Photosynthesis, Contract law…" maxLength={200} aria-label="Topic" style={field} onKeyDown={(e) => e.key === "Enter" && void build()} />
        <Chips>{IDEAS.map((t) => <Chip key={t} onClick={() => setTopic(t)}>{t}</Chip>)}</Chips>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 6000))} rows={4} placeholder="Optional: paste your lecture notes or slide text here, and Smith will teach exactly what your lecturer covered, but much clearer." aria-label="Your class notes" style={{ ...field, resize: "vertical", lineHeight: 1.5 }} />
        <Note>Your level</Note>
        <Chips>{LEVELS.map((l) => <Chip key={l} on={level === l} onClick={() => setLevel(l)}>{LEVEL_NAMES[l]}</Chip>)}</Chips>
        <Chips>
          <Chip on={depth === "quick"} onClick={() => setDepth("quick")}>Quick (4–5 lessons)</Chip>
          <Chip on={depth === "full"} onClick={() => setDepth("full")}>Full course (7–10)</Chip>
        </Chips>
        <select value={language} onChange={(e) => setLanguage(e.target.value as (typeof LANGS)[number])} aria-label="Language" style={field}>
          {LANGS.map((l) => <option key={l} value={l}>{l === "auto" ? "Language: same as my topic" : l}</option>)}
        </select>
        <Btn primary disabled={!!busy || topic.trim().length < 2} onClick={() => void build()}>{busy ? "SMITH IS THINKING…" : "Build my class"}</Btn>
        {error && <Note>{error}</Note>}
      </Card>
      {courses.length > 0 && (
        <Card title="My courses">
          {courses.map((c) => (
            <Item key={c.id}>
              <Row>
                <Grow>
                  <strong>{c.title}</strong>
                  <div style={{ fontSize: 12.5, opacity: 0.75 }}>{progress(c)}% done · {c.lessons.length} lessons</div>
                </Grow>
                <Btn onClick={() => { setOpenId(c.id); setLessonIdx(null); }}>Open</Btn>
              </Row>
            </Item>
          ))}
        </Card>
      )}
    </>
  );
}
