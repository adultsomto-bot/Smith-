import { Link } from "react-router-dom";
import { BookOpen, Calculator, CalendarDays, Camera, FolderKanban, Globe, GraduationCap, Heart, Languages, Library, ListChecks, PenLine, Quote, Radio, Scale, Timer, Wallet } from "lucide-react";
import { ToolPage } from "../components/ToolPage";
import { Card, Note } from "../components/ToolUi";

const TOOLS = [
  { to: "/study", icon: BookOpen, name: "Study mode", text: "Turn notes and past papers into timed quizzes." },
  { to: "/live", icon: Radio, name: "Live quiz room", text: "Play a quiz with classmates at the same time." },
  { to: "/project", icon: FolderKanban, name: "Project companion", text: "Chapters, deadlines and Smith's review for your project." },
  { to: "/notes", icon: Library, name: "My course notes", text: "Save notes by course, then ask questions from them." },
  { to: "/scan", icon: Camera, name: "Scan to notes", text: "Photos of a board or page become clean typed notes." },
  { to: "/cite", icon: Quote, name: "Reference helper", text: "APA, Harvard and IEEE references in seconds." },
  { to: "/gpa", icon: Calculator, name: "CGPA calculator", text: "Your CGPA, class of degree and what you need next." },
  { to: "/write", icon: PenLine, name: "Writing coach", text: "Fix, improve or mark your essays and assignments, like a lecturer would." },
  { to: "/teach", icon: GraduationCap, name: "Teach Me", text: "Type any topic. Smith builds a course and teaches every lesson in depth, with reference pictures." },
  { to: "/tasks", icon: ListChecks, name: "Assignments", text: "Deadlines in one list, due soon shows on your start screen." },
  { to: "/timetable", icon: CalendarDays, name: "Timetable", text: "Your lectures and a morning class reminder." },
  { to: "/opportunities", icon: Globe, name: "Opportunities", text: "Scholarships, internships and competitions to apply for." },
  { to: "/budget", icon: Wallet, name: "Budget", text: "Track spending in naira and see where it goes." },
  { to: "/languages", icon: Languages, name: "Languages", text: "Igbo, Yoruba and Hausa phrases and quizzes." },
  { to: "/focus", icon: Timer, name: "Focus timer", text: "Timed study rounds with a daily streak." },
  { to: "/convert", icon: Scale, name: "Unit converter", text: "Length, mass, pressure, energy, temperature and more, offline." },
  { to: "/calm", icon: Heart, name: "Calm and check-in", text: "Mood check-in, breathing and small resets." },
];

export default function ToolsPage() {
  return (
    <ToolPage title="All tools">
      {TOOLS.map((t) => (
        <Link key={t.to} to={t.to} style={{ textDecoration: "none", color: "inherit" }}>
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
      ))}
    </ToolPage>
  );
}
