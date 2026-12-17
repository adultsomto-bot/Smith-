import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./Dialog";
import { Button } from "./Button";

// Bump this id whenever there is something new to announce. It is shown once per person, per device.
const VERSION = "2026-12-17b";
const KEY = "smith.whatsnew";
const ITEMS: { title: string; text: string; how: string; to?: string }[] = [
  { title: "Pictures in answers", text: "When Smith explains something you can see, like a sensor, an organ or a machine, it can add a real reference photo with a note on what to look at.", how: "Just ask, e.g. \"How does a thermocouple work?\". Tap a picture to open its source." },
  { title: "Teach Me, now a full tutor", text: "Didn't understand a lesson? Tap Explain simpler, Real-life analogy, More examples, Slower steps or How it's asked in exams. Ask your own question about the lesson and take a 5-question quiz with the reason for every answer.", how: "Open any lesson and scroll down. You can also paste your lecture notes when building a class, and Smith teaches exactly what your lecturer covered.", to: "/teach" },
  { title: "Teach Me basics", text: "Type any topic and Smith builds a course, then teaches every lesson in depth: what it is first, then examples, pictures and practice.", how: "Open Teach Me, type a topic, pick your level, then tap Build my class. Download any lesson as a PDF.", to: "/teach" },
  { title: "Writing coach", text: "Fix mistakes, improve, reword, summarise or get your essay marked out of 100.", how: "Paste your text, choose what you want, and tap Go. Tap Use this version to keep the result.", to: "/write" },
  { title: "Every tool upgraded", text: "Budget, references, languages, calm, scan, opportunities, timetable, CGPA, projects, notes, tasks, focus and the unit converter all got new features.", how: "Open Tools, use the search box, and look under Recently used for your favourites.", to: "/tools" },
  { title: "Maths shown properly", text: "Formulas now appear as clean symbols in chat, voice and PDFs.", how: "Nothing to do. Ask any maths or physics question." },
  { title: "Focus timer and Assignments", text: "Timed study rounds with a daily streak, and one list of deadlines that shows on your start screen.", how: "Open Focus to start a round. Add deadlines under Tasks.", to: "/focus" },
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
              <span style={{ fontSize: "0.85rem" }}><strong>How to use: </strong>{i.how}</span>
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
