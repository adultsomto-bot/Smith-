import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { postCourseShare, type SharedCourse } from "../endpoints/share/course_POST.schema";
import { cleanCourses, COURSES_KEY } from "../helpers/courses";
import { toast } from "../helpers/toast";

export default function SharedCoursePage() {
  const [data, setData] = useState<SharedCourse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("c") ?? "";
    postCourseShare<SharedCourse>({ op: "get", code }).then(setData).catch((e: Error) => setError(e.message));
  }, []);
  const save = () => {
    if (!data) return;
    let list: unknown[] = [];
    try { list = JSON.parse(localStorage.getItem(COURSES_KEY) ?? "[]"); } catch { /* start fresh */ }
    if (cleanCourses(list).length >= 8) { toast.error("You already have 8 courses. Delete one in Teach Me first."); return; }
    const copy = { ...data.course, id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, createdAt: Date.now() };
    try { localStorage.setItem(COURSES_KEY, JSON.stringify([copy, ...cleanCourses(list)])); } catch { toast.error("This phone has no room left."); return; }
    toast.success("Saved to Teach Me");
    navigate("/teach");
  };
  const c = data?.course;
  return (
    <div style={{ minHeight: "100dvh", background: "var(--background, #f3faff)", color: "var(--foreground, #10263a)" }}>
      <main style={{ maxWidth: 720, margin: "0 auto", padding: "24px 16px 64px", fontFamily: "system-ui, sans-serif", lineHeight: 1.6 }}>
        <title>{c ? `${c.title} · Smith` : "Shared course · Smith"}</title>
        <meta name="robots" content="noindex" />
        <a href="/" style={{ color: "#1d8fd1", fontWeight: 600, textDecoration: "none" }}>Open Smith</a>
        {error && <p>{error}</p>}
        {!c && !error && <p>Loading…</p>}
        {c && (
          <>
            <h1 style={{ fontSize: "1.5rem", margin: "14px 0 4px" }}>{c.title}</h1>
            <p style={{ opacity: 0.75, marginTop: 0 }}>{c.summary}</p>
            <ol>{c.lessons.map((l, i) => <li key={i}><b>{l.title}</b>: {l.goal}</li>)}</ol>
            <button onClick={save} style={{ padding: "12px 18px", borderRadius: 12, border: 0, background: "#1d8fd1", color: "#fff", font: "inherit", fontWeight: 600 }}>
              Save a copy to my Teach Me
            </button>
            <p style={{ opacity: 0.65, fontSize: "0.85rem" }}>You'll need to be signed in to Smith on this phone. Your progress starts from zero.</p>
          </>
        )}
      </main>
    </div>
  );
}
