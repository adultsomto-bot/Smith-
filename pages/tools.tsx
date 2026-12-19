import { useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Binary, Calculator, CalendarCheck, CalendarClock, ClipboardCheck, Layers, Repeat, Sigma, Type, Users, Zap, Wrench, CalendarDays, Camera, FolderKanban, Globe, GraduationCap, Heart, Languages, Library, ListChecks, PenLine, Quote, Radio, Scale, Timer, Wallet } from "lucide-react";
import { RECENT_KEY } from "../helpers/track";
import { ToolPage } from "../components/ToolPage";
import { Card, Note } from "../components/ToolUi";

const TOOLS = [
  { to: "/study", group: "Learn", icon: BookOpen, name: "Study mode", text: "Turn notes and past papers into timed quizzes." },
  { to: "/live", group: "Learn", icon: Radio, name: "Live quiz room", text: "Play a quiz with classmates at the same time." },
  { to: "/project", group: "Write", icon: FolderKanban, name: "Project companion", text: "Chapters, deadlines and Smith's review for your project." },
  { to: "/notes", group: "Learn", icon: Library, name: "My course notes", text: "Save notes by course, then ask questions from them." },
  { to: "/scan", group: "Learn", icon: Camera, name: "Scan to notes", text: "Photos of a board or page become clean typed notes." },
  { to: "/cite", group: "Write", icon: Quote, name: "Reference helper", text: "APA, Harvard and IEEE references in seconds." },
  { to: "/gpa", group: "Plan", icon: Calculator, name: "CGPA calculator", text: "Your CGPA, class of degree and what you need next." },
  { to: "/write", group: "Write", icon: PenLine, name: "Writing coach", text: "Fix, improve or mark your essays and assignments, like a lecturer would." },
  { to: "/teach", group: "Learn", icon: GraduationCap, name: "Teach Me", text: "Type any topic. Smith builds a course and teaches every lesson in depth, with reference pictures." },
  { to: "/tasks", group: "Plan", icon: ListChecks, name: "Assignments", text: "Deadlines in one list, due soon shows on your start screen." },
  { to: "/timetable", group: "Plan", icon: CalendarDays, name: "Timetable", text: "Your lectures and a morning class reminder." },
  { to: "/opportunities", group: "Plan", icon: Globe, name: "Opportunities", text: "Scholarships, internships and competitions to apply for." },
  { to: "/budget", group: "Life", icon: Wallet, name: "Budget", text: "Track spending in naira and see where it goes." },
  { to: "/languages", group: "Learn", icon: Languages, name: "Languages", text: "Igbo, Yoruba and Hausa phrases and quizzes." },
  { to: "/focus", group: "Plan", icon: Timer, name: "Focus timer", text: "Timed study rounds with a daily streak." },
  { to: "/convert", group: "Life", icon: Scale, name: "Unit converter", text: "Length, mass, pressure, energy, temperature and more, offline." },
  { to: "/equations", group: "Learn", icon: Sigma, name: "Equation solver", text: "Solve equations and simultaneous equations, differentiate and integrate. Works offline." },
  { to: "/solver", group: "Learn", icon: Sigma, name: "Problem solver", text: "Type or photograph a problem: full working, a hint, or a check of your answer." },
  { to: "/debug", group: "Learn", icon: Wrench, name: "Code and circuit helper", text: "Fix code and Arduino errors, check a circuit, or understand code line by line." },
  { to: "/flashcards", group: "Learn", icon: Layers, name: "Flashcards", text: "Cards that come back when you are about to forget them." },
  { to: "/planner", group: "Plan", icon: CalendarClock, name: "Study planner", text: "Spread your topics across the days left before an exam." },
  { to: "/exams", group: "Plan", icon: CalendarCheck, name: "Exam countdown", text: "Days left for every exam, nearest first." },
  { to: "/attendance", group: "Plan", icon: ClipboardCheck, name: "Attendance tracker", text: "Stay above 75% and see how many classes you can still miss." },
  { to: "/score", group: "Plan", icon: Calculator, name: "Exam score needed", text: "What you must score in the exam for an A, B or C." },
  { to: "/habits", group: "Life", icon: Repeat, name: "Habit tracker", text: "Tick off daily habits and keep your streak." },
  { to: "/class", group: "Life", icon: Users, name: "Class board", text: "Join your course mates with a code and share deadlines and notes." },
  { to: "/groups", group: "Life", icon: Users, name: "Group maker", text: "Split your class list into fair random groups." },
  { to: "/calculator", group: "Learn", icon: Sigma, name: "Scientific calculator", text: "Trig, logs, powers and brackets, in degrees or radians." },
  { to: "/formulas", group: "Learn", icon: Wrench, name: "Formula sheet", text: "Physics, electronics, control, motors and maths, searchable offline." },
  { to: "/resistor", group: "Learn", icon: Zap, name: "Resistor colour code", text: "Pick the colours, get the value. Works for 4 and 5 bands." },
  { to: "/bases", group: "Learn", icon: Binary, name: "Number bases", text: "Binary, octal, decimal and hex, converted together." },
  { to: "/counter", group: "Write", icon: Type, name: "Word counter", text: "Words, characters, reading time and a word-limit check." },
  { to: "/calm", group: "Life", icon: Heart, name: "Calm and check-in", text: "Mood check-in, breathing and small resets." },
];

const GROUPS = ["Learn", "Write", "Plan", "Life"] as const;

export default function ToolsPage() {
  const [q, setQ] = useState("");
  const recent = (() => {
    try { return (JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[]).map((p) => TOOLS.find((t) => t.to === p)).filter((t): t is (typeof TOOLS)[number] => !!t); } catch { return []; }
  })();
  const needle = q.trim().toLowerCase();
  const match = (t: (typeof TOOLS)[number]) => !needle || `${t.name} ${t.text} ${t.group}`.toLowerCase().includes(needle);
  const row = (t: (typeof TOOLS)[number], key: string) => (
    <Link key={key} to={t.to} style={{ textDecoration: "none", color: "inherit" }}>
      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <t.icon size={22} />
          <div style={{ minWidth: 0 }}>
            <strong>{t.name}</strong>
            <Note>{t.text}</Note>
          </div>
        </div>
      </Card>
    </Link>
  );
  return (
    <ToolPage title="All tools">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tools, e.g. essay, deadline, quiz" aria-label="Search tools" />
      {!needle && recent.length > 0 && (
        <>
          <Note>Recently used</Note>
          {recent.slice(0, 3).map((t) => row(t, "r" + t.to))}
        </>
      )}
      {GROUPS.map((g) => {
        const list = TOOLS.filter((t) => t.group === g && match(t));
        return list.length ? (
          <div key={g} style={{ display: "contents" }}>
            <Note>{g}</Note>
            {list.map((t) => row(t, t.to))}
          </div>
        ) : null;
      })}
      {needle && !TOOLS.some(match) && <Note>No tool matches that. Try a simpler word.</Note>}
    </ToolPage>
  );
}
