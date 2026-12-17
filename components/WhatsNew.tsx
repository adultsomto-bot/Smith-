import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./Dialog";
import { Button } from "./Button";

// Bump this id whenever there is something new to announce. It is shown once per person, per device.
const VERSION = "2026-12-16";
const KEY = "smith.whatsnew";
const ITEMS: { title: string; text: string; to?: string }[] = [
  { title: "Every tool upgraded", text: "Budget, references, languages, calm, scan, opportunities, timetable, CGPA, projects, notes, tasks, focus, converter and more all got new features.", to: "/tools" },
  { title: "Writing coach", text: "Paste an essay: fix mistakes, improve it, reword it or get marked out of 100 like a lecturer.", to: "/write" },
  { title: "Teach Me", text: "Type any topic and Smith builds a course, then teaches every lesson in depth with reference pictures from several free sources, examples and practice.", to: "/teach" },
  { title: "Maths shown properly", text: "Formulas now read as clean symbols in chat, voice and PDFs.", to: "/" },
  { title: "Unit converter", text: "Convert length, mass, pressure, energy, temperature and more, even offline.", to: "/convert" },
  { title: "Assignments", text: "Keep deadlines in one list; anything due soon shows on your start screen.", to: "/tasks" },
  { title: "Focus timer", text: "Timed study rounds that keep counting in the background, with a daily streak.", to: "/focus" },
  { title: "Live quiz rooms", text: "Host a Study set and let friends join with a code for a live, timed scoreboard.", to: "/live" },
  { title: "More student tools", text: "References, project helper, scan to notes, ask across your notes, opportunities, budget, calm space and language practice.", to: "/tools" },
  { title: "CGPA calculator", text: "Add your courses and see your CGPA, class of degree and what you need to reach a target.", to: "/gpa" },
  { title: "Timetable", text: "Keep your lectures in one place and get a notification each morning with that day's classes.", to: "/timetable" },
  { title: "Backup your chats", text: "Settings → Your data lets you download all your chats and restore them on any phone." },
  { title: "Faster, sharper replies", text: "Smith answers first, double-checks numbers, and no longer re-sends old photos on every message." },
];

const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return VERSION;
  }
};

/** A short "what's new" card, shown once after an update. New people (no chats yet) get the tour instead. */
export const WhatsNew = ({ ready, hasChats }: { ready: boolean; hasChats: boolean }) => {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!ready) return;
    if (read() === VERSION) return;
    if (!hasChats) {
      try {
        localStorage.setItem(KEY, VERSION);
      } catch {
        /* ignore */
      }
      return;
    }
    const t = setTimeout(() => setOpen(true), 1200);
    return () => clearTimeout(t);
  }, [ready, hasChats]);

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
        <DialogHeader>
          <DialogTitle>What's new in Smith</DialogTitle>
          <DialogDescription>A few things you can try today.</DialogDescription>
        </DialogHeader>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {ITEMS.map((i) => (
            <div key={i.title} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <strong>{i.title}</strong>
              <span style={{ fontSize: "0.88rem", opacity: 0.8 }}>{i.text}</span>
              {i.to && (
                <button
                  type="button"
                  style={{ alignSelf: "flex-start", background: "none", border: 0, padding: 0, color: "var(--primary-text)", font: "inherit", fontWeight: 600, cursor: "pointer" }}
                  onClick={() => {
                    close();
                    navigate(i.to!);
                  }}
                >
                  Open
                </button>
              )}
            </div>
          ))}
        </div>
        <Button onClick={close}>Got it</Button>
      </DialogContent>
    </Dialog>
  );
};
