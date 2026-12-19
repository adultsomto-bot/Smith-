import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./Dialog";
import { Activity, ArrowRight, BookOpen, GraduationCap, Image as ImageIcon, LayoutGrid, Lightbulb, PenLine, Sigma, Timer, type LucideIcon } from "lucide-react";
import { SmithMark } from "./SmithMark";
import { Button } from "./Button";
import styles from "./WhatsNew.module.css";

// Bump this id whenever there is something new to announce. It is shown once per person, per device.
export const WHATSNEW_VERSION = "2026-12-19a";
export const WHATSNEW_KEY = "smith.whatsnew";
const VERSION = WHATSNEW_VERSION;
const KEY = WHATSNEW_KEY;
const ITEMS: { icon: LucideIcon; title: string; text: string; how: string; to?: string }[] = [
  { icon: LayoutGrid, title: "Class board, shared courses and more", text: "Make a class board and join course mates with a code to share deadlines, notes and questions. Share a Teach Me course by link. Teach Me now shows your weak spots and drills them. Photo problem solver, a code and circuit helper, and an Explain in setting (simple English, Pidgin, Igbo, Yoruba, Hausa). Settings also shows how much tool data you have saved.", how: "Open Tools and look for Class board, Problem solver and Code and circuit helper. Open a course in Teach Me for Share and weak spots.", to: "/tools" },
  { icon: LayoutGrid, title: "12 new study tools", text: "Flashcards that return when you are about to forget, a study planner, exam countdown, attendance tracker (stay above 75%), exam-score-needed, habit tracker, group maker, scientific calculator, formula sheet, resistor colour code, number bases and a word counter.", how: "Open All tools and pick one. Your cards, exams, attendance, habits and plans are saved to your account.", to: "/tools" },
  { icon: LayoutGrid, title: "Your tools now follow you", text: "Courses, notes, budget, tasks, timetable, CGPA and your other tool data are now saved privately to your account, so a new phone or cleared browser gets them all back.", how: "Nothing to do. Sign in on the new phone and open Smith. You can also download a backup file in Settings." },
  { icon: ImageIcon, title: "Pictures beside the text", text: "When seeing the real thing helps, like a sensor or a body part, Smith shows small photos beside each item, up to 8 in one answer. Every photo is checked first, so you get no photo rather than a wrong one.", how: "Just ask, e.g. \"What are the types of sensors?\". Tap a photo to open its source." },
  { icon: Activity, title: "Flow diagrams", text: "Smith can draw a process as clear step-by-step cards with arrows, like how a sensor turns heat into a signal.", how: "Ask how something works, e.g. \"How does a sensor work?\"." },
  { icon: BookOpen, title: "Revision sheet and final exam", text: "After studying a course in Teach Me, Smith builds a one-page revision sheet from all your lessons and sets a final exam with the reason for every answer.", how: "Open a course in Teach Me and scroll to Revise the whole course. Download the sheet as a PDF.", to: "/teach" },
  { icon: GraduationCap, title: "Teach Me, now a full tutor", text: "Didn't understand a lesson? Tap Explain simpler, Real-life analogy, More examples, Slower steps or How it's asked in exams. Ask your own question about the lesson and take a 5-question quiz with the reason for every answer.", how: "Open any lesson and scroll down. You can also paste your lecture notes when building a class, and Smith teaches exactly what your lecturer covered.", to: "/teach" },
  { icon: BookOpen, title: "Teach Me basics", text: "Type any topic and Smith builds a course, then teaches every lesson in depth: what it is first, then examples, pictures and practice.", how: "Open Teach Me, type a topic, pick your level, then tap Build my class. Download any lesson as a PDF.", to: "/teach" },
  { icon: PenLine, title: "Writing coach", text: "Fix mistakes, improve, reword, summarise or get your essay marked out of 100.", how: "Paste your text, choose what you want, and tap Go. Tap Use this version to keep the result.", to: "/write" },
  { icon: LayoutGrid, title: "Every tool upgraded", text: "Budget, references, languages, calm, scan, opportunities, timetable, CGPA, projects, notes, tasks, focus and the unit converter all got new features.", how: "Open Tools, use the search box, and look under Recently used for your favourites.", to: "/tools" },
  { icon: Sigma, title: "Maths shown properly", text: "Formulas now appear as clean symbols in chat, voice and PDFs.", how: "Nothing to do. Ask any maths or physics question." },
  { icon: Timer, title: "Focus timer and Assignments", text: "Timed study rounds with a daily streak, and one list of deadlines that shows on your start screen.", how: "Open Focus to start a round. Add deadlines under Tasks.", to: "/focus" },
];

const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return VERSION;
  }
};

/** A short "what's new" card, shown once after an update. Brand-new people see the tour first and skip this. */
export const WhatsNew = ({ ready }: { ready: boolean }) => {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!ready) return;
    if (read() === VERSION) return;
    const t = setTimeout(() => setOpen(true), 1200);
    return () => clearTimeout(t);
  }, [ready]);

  const close = () => {
    setOpen(false);
    try {
      localStorage.setItem(KEY, VERSION);
    } catch {
      /* ignore */
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader className={styles.head}>
          <div className={styles.hero}>
            <SmithMark size={44} />
            <div>
              <DialogTitle className={styles.heroTitle}>What's new in Smith</DialogTitle>
              <DialogDescription className={styles.heroSub}>{ITEMS.length} things you can try today</DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <ul className={styles.list}>
          {ITEMS.map((i, n) => {
            const Icon = i.icon;
            return (
              <li key={i.title} className={styles.card} style={{ animationDelay: `${n * 60}ms`, ["--hue" as string]: `${190 + n * 13}` }}>
                <span className={styles.tile}><Icon size={20} /></span>
                <div className={styles.body}>
                  <div className={styles.titleRow}>
                    <strong className={styles.title}>{i.title}</strong>
                    {n < 2 && <span className={styles.badge}>New</span>}
                  </div>
                  <p className={styles.text}>{i.text}</p>
                  <p className={styles.how}><Lightbulb size={15} /><span><b>How to use:</b> {i.how}</span></p>
                  {i.to && (
                    <button type="button" className={styles.open} onClick={() => { close(); navigate(i.to!); }}>
                      Try it now <ArrowRight size={15} />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <div className={styles.foot}>
          <Button shape="pill" size="lg" onClick={close} style={{ width: "100%" }}>Got it, let's go</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
