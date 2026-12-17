import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft, Bell, BellOff, Plus, Trash2 } from "lucide-react";
import { useAuth } from "../helpers/useAuth";
import { SplashScreen } from "../components/AccessScreens";
import { enablePush } from "../helpers/pushClient";
import { postTimetable } from "../endpoints/timetable_POST.schema";
import { DAYS, byTime, loadEntries, newEntry, nextClass, saveEntries, type ClassEntry } from "../helpers/timetable";
import { toast } from "../helpers/toast";
import { track } from "../helpers/track";
import styles from "./gpa.module.css";

export default function TimetablePage() {
  const { authState } = useAuth();
  if (authState.type === "loading") return <SplashScreen />;
  if (authState.type !== "authenticated") return <Navigate to="/" replace />;
  return <Timetable />;
}

function Timetable() {
  useEffect(() => track("timetable"), []);
  const [entries, setEntries] = useState<ClassEntry[]>(() => loadEntries());
  const [remind, setRemind] = useState(false);
  const loaded = useRef(false);
  const remindRef = useRef(false);
  remindRef.current = remind;

  // Pull the server copy once (it knows the reminder choice); the device copy wins if the server has none.
  useEffect(() => {
    postTimetable({ op: "get" })
      .then((t) => {
        setRemind(t.remind);
        if (t.known && t.entries.length && loadEntries().length === 0) setEntries(t.entries);
      })
      .catch(() => undefined)
      .finally(() => {
        loaded.current = true;
      });
  }, []);

  // Save on the device always; on the server only when reminders are on (that is what the reminder reads).
  useEffect(() => {
    saveEntries(entries);
    if (!loaded.current) return;
    const t = setTimeout(() => {
      if (remindRef.current) postTimetable({ op: "save", entries, remind: true }).catch(() => undefined);
    }, 800);
    return () => clearTimeout(t);
  }, [entries]);

  const next = useMemo(() => nextClass(entries), [entries]);
  const patch = (id: string, p: Partial<ClassEntry>) => setEntries((l) => l.map((e) => (e.id === id ? { ...e, ...p } : e)));

  const toggleRemind = async () => {
    const on = !remind;
    try {
      if (on && typeof Notification !== "undefined" && Notification.permission !== "granted") {
        await enablePush();
        if (Notification.permission !== "granted") {
          toast.error("Notifications are blocked for Smith. Allow them in your browser's site settings, then try again.");
          return;
        }
      }
      await postTimetable({ op: "save", entries, remind: on });
      setRemind(on);
      toast.success(on ? "You'll get a notification each morning with that day's classes." : "Class reminders are off.");
    } catch {
      toast.error("Couldn't change that. Try again.");
    }
  };

  // Two classes on the same day whose times overlap.
  const clashes = useMemo(() => {
    const bad = new Set<string>();
    for (const d of [0, 1, 2, 3, 4, 5, 6]) {
      const l = entries.filter((e) => e.day === d).sort(byTime);
      for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (l[j].start < l[i].end && l[i].start < l[j].end) { bad.add(l[i].id); bad.add(l[j].id); }
    }
    return bad;
  }, [entries]);
  const asText = () =>
    [1, 2, 3, 4, 5, 6, 0].map((d) => ({ d, l: entries.filter((e) => e.day === d).sort(byTime) })).filter((x) => x.l.length)
      .map((x) => `${DAYS[x.d]}\n${x.l.map((e) => `  ${e.start}-${e.end}  ${e.course || "Class"}${e.venue ? ` (${e.venue})` : ""}`).join("\n")}`).join("\n\n");
  const shareTable = async () => {
    const text = `My timetable\n\n${asText()}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast.success("Copied"); }
    } catch { /* cancelled */ }
  };
  const today = new Date().getDay();
  const order = [1, 2, 3, 4, 5, 6, 0];

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link to="/" className={styles.back} aria-label="Back to Smith"><ArrowLeft size={20} /></Link>
        <h1>Timetable</h1>
      </header>
      <main className={styles.main}>
        <section className={styles.hero}>
          <div>
            <strong>{next ? "Next class" : "No classes yet"}</strong>
            <span>
              {next
                ? `${next.entry.course || "Class"} · ${next.inDays === 0 ? "today" : next.inDays === 1 ? "tomorrow" : DAYS[next.entry.day]} ${next.entry.start}${next.entry.venue ? ` · ${next.entry.venue}` : ""}`
                : "Add your lectures below."}
            </span>
          </div>
        </section>

        <button className={styles.addSem} onClick={toggleRemind}>
          {remind ? <BellOff size={16} /> : <Bell size={16} />} {remind ? "Turn off morning class reminder" : "Remind me each morning (5:30 am)"}
        </button>

        {clashes.size > 0 && <p className={styles.bad}>Two of your classes overlap (marked in red below). Check the times.</p>}
        {entries.length > 0 && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className={styles.addSem} onClick={() => void shareTable()}>Share my timetable</button>
            <button className={styles.addSem} onClick={() => { window.location.assign(`/?q=${encodeURIComponent(`Here is my weekly timetable:\n${asText()}\n\nFind my free gaps and build a realistic weekly study plan around it, with specific slots, breaks and time for rest.`.slice(0, 480))}`); }}>Plan study around it</button>
          </div>
        )}

        {order.map((d) => {
          const list = entries.filter((e) => e.day === d).sort(byTime);
          return (
            <section key={d} className={styles.card}>
              <div className={styles.cardTop}>
                <strong style={{ flex: 1 }}>{DAYS[d]}{d === today ? " · today" : ""}</strong>
                <button className={styles.icon} aria-label={`Add class on ${DAYS[d]}`} onClick={() => setEntries((l) => (l.length < 60 ? [...l, newEntry(d)] : l))}><Plus size={16} /></button>
              </div>
              {list.length === 0 && <span className={styles.note}>Free day</span>}
              {list.map((e) => (
                <div key={e.id} className={styles.tt} style={clashes.has(e.id) ? { outline: "2px solid #ef4444", outlineOffset: 2, borderRadius: 8 } : undefined}>
                  <input className={styles.cName} placeholder="Course" value={e.course} maxLength={40} onChange={(ev) => patch(e.id, { course: ev.target.value })} />
                  <input type="time" value={e.start} aria-label="Starts" onChange={(ev) => ev.target.value && patch(e.id, { start: ev.target.value })} />
                  <input type="time" value={e.end} aria-label="Ends" onChange={(ev) => ev.target.value && patch(e.id, { end: ev.target.value })} />
                  <input className={styles.cName} placeholder="Venue" value={e.venue} maxLength={40} onChange={(ev) => patch(e.id, { venue: ev.target.value })} />
                  <button className={styles.icon} aria-label="Remove class" onClick={() => setEntries((l) => l.filter((x) => x.id !== e.id))}><Trash2 size={15} /></button>
                </div>
              ))}
            </section>
          );
        })}
        <p className={styles.note}>Kept on this device. If you turn the reminder on, a copy is saved to your account so Smith can message you each morning.</p>
      </main>
    </div>
  );
}
