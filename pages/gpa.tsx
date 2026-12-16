import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, Share2, Trash2, Target } from "lucide-react";
import { useAuth } from "../helpers/useAuth";
import { SplashScreen } from "../components/AccessScreens";
import {
  GRADE_LIST, cgpaOf, degreeClass, gpaOf, loadSemesters, neededAverage, newCourse, newSemester, round2, saveSemesters,
  type Grade, type Semester,
} from "../helpers/cgpa";
import { toast } from "../helpers/toast";
import { track } from "../helpers/track";
import styles from "./gpa.module.css";

export default function GpaPage() {
  const { authState } = useAuth();
  if (authState.type === "loading") return <SplashScreen />;
  if (authState.type !== "authenticated") return <Navigate to="/" replace />;
  return <Calculator />;
}

function Calculator() {
  useEffect(() => track("cgpa"), []);
  const navigate = useNavigate();
  const [sems, setSems] = useState<Semester[]>(() => loadSemesters());
  const [target, setTarget] = useState("4.50");
  const [left, setLeft] = useState("60");
  useEffect(() => saveSemesters(sems), [sems]);

  const total = useMemo(() => cgpaOf(sems), [sems]);
  const plan = neededAverage(total.units, total.points, Number(left) || 0, Number(target) || 0);

  const patch = (id: string, f: (s: Semester) => Semester) => setSems((p) => p.map((s) => (s.id === id ? f(s) : s)));

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link to="/" className={styles.back} aria-label="Back to Smith"><ArrowLeft size={20} /></Link>
        <h1>CGPA calculator</h1>
      </header>
      <main className={styles.main}>
        <section className={styles.hero}>
          <div className={styles.big}>{total.units ? round2(total.gpa).toFixed(2) : "0.00"}</div>
          <div>
            <strong>{degreeClass(total.gpa, total.units)}</strong>
            <span>{total.units} units counted · 5.0 scale</span>
          </div>
        </section>

        {total.units > 0 && (
          <button
            className={styles.addSem}
            onClick={async () => {
              const text = `My CGPA is ${round2(total.gpa).toFixed(2)} (${degreeClass(total.gpa, total.units)}) over ${total.units} units.\n` +
                sems.map((x) => `${x.name}: GPA ${round2(gpaOf(x.courses).gpa).toFixed(2)}`).join("\n");
              try {
                if (navigator.share) await navigator.share({ text });
                else {
                  await navigator.clipboard.writeText(text);
                  toast.success("Copied");
                }
              } catch {
                /* cancelled */
              }
            }}
          >
            <Share2 size={16} /> Share my result
          </button>
        )}

        {total.units > 0 && (
          <button
            className={styles.addSem}
            onClick={() => {
              const q = `My CGPA is ${round2(total.gpa).toFixed(2)} (${degreeClass(total.gpa, total.units)}) over ${total.units} units on a 5.0 scale. ` +
                `Semester GPAs: ${sems.map((x) => round2(gpaOf(x.courses).gpa).toFixed(2)).join(", ")}. What should I do to improve it?`;
              navigate(`/?q=${encodeURIComponent(q.slice(0, 480))}`);
            }}
          >
            Ask Smith how to improve it
          </button>
        )}

        {sems.map((s) => {
          const g = gpaOf(s.courses);
          return (
            <section key={s.id} className={styles.card}>
              <div className={styles.cardTop}>
                <input className={styles.semName} value={s.name} maxLength={40} onChange={(e) => patch(s.id, (x) => ({ ...x, name: e.target.value }))} aria-label="Semester name" />
                <span className={styles.gpa}>GPA {round2(g.gpa).toFixed(2)}</span>
                {sems.length > 1 && (
                  <button className={styles.icon} aria-label="Delete semester" onClick={() => setSems((p) => p.filter((x) => x.id !== s.id))}><Trash2 size={16} /></button>
                )}
              </div>
              {s.courses.map((c) => (
                <div key={c.id} className={styles.course}>
                  <input className={styles.cName} placeholder="Course (e.g. MTH 101)" value={c.name} maxLength={40}
                    onChange={(e) => patch(s.id, (x) => ({ ...x, courses: x.courses.map((y) => (y.id === c.id ? { ...y, name: e.target.value } : y)) }))} />
                  <input className={styles.cUnits} type="number" inputMode="numeric" min={0} max={12} value={c.units} aria-label="Units"
                    onChange={(e) => patch(s.id, (x) => ({ ...x, courses: x.courses.map((y) => (y.id === c.id ? { ...y, units: Number(e.target.value) } : y)) }))} />
                  <select className={styles.cGrade} value={c.grade} aria-label="Grade"
                    onChange={(e) => patch(s.id, (x) => ({ ...x, courses: x.courses.map((y) => (y.id === c.id ? { ...y, grade: e.target.value as Grade } : y)) }))}>
                    {GRADE_LIST.map((gr) => <option key={gr} value={gr}>{gr}</option>)}
                  </select>
                  <button className={styles.icon} aria-label="Remove course" onClick={() => patch(s.id, (x) => ({ ...x, courses: x.courses.filter((y) => y.id !== c.id) }))}><Trash2 size={15} /></button>
                </div>
              ))}
              <button className={styles.add} onClick={() => patch(s.id, (x) => ({ ...x, courses: x.courses.length < 20 ? [...x.courses, newCourse()] : x.courses }))}><Plus size={15} /> Add course</button>
              
            </section>
          );
        })}

        <button className={styles.addSem} onClick={() => setSems((p) => (p.length < 20 ? [...p, newSemester(p.length + 1)] : p))}><Plus size={16} /> Add semester</button>

        <section className={styles.card}>
          <h2 className={styles.h}><Target size={16} /> What do I need?</h2>
          <div className={styles.plan}>
            <label>Target CGPA<input type="number" step="0.01" min={0} max={5} value={target} onChange={(e) => setTarget(e.target.value)} /></label>
            <label>Units still to take<input type="number" min={1} max={200} value={left} onChange={(e) => setLeft(e.target.value)} /></label>
          </div>
          {plan && (
            <p className={plan.possible ? styles.ok : styles.bad}>
              {plan.possible
                ? plan.need <= 0 ? "You are already above that target, even with all F's." : `You need an average of ${plan.need.toFixed(2)} over the next ${left} units${plan.need >= 4.95 ? ", which means straight A's" : ""}.`
                : `That target is out of reach: you would need ${plan.need.toFixed(2)}, and the top grade is 5.00.`}
            </p>
          )}
        </section>
        <p className={styles.note}>A=5, B=4, C=3, D=2, E=1, F=0. Saved on this device only. Check your school's rules for how repeats and carry-overs count.</p>
      </main>
    </div>
  );
}
