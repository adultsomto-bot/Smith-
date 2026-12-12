import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./Dialog";
import { Button } from "./Button";
import { Input } from "./Input";
import { BADGES, daysUntil, focusMinutesToday, focusMinutesTotal, study, useStudy, type Stats } from "../helpers/studySpace";
import styles from "./StudySpaceDialog.module.css";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stats: Stats;
  /** Sends a message to Smith (used for the revision plan). */
  onAsk: (prompt: string) => void;
}

type Tab = "exams" | "focus" | "badges";
const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const niceDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short", year: "numeric" });
};

export const StudySpaceDialog = ({ open, onOpenChange, stats, onAsk }: Props) => {
  const st = useStudy();
  const [tab, setTab] = useState<Tab>("exams");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [, tick] = useState(0);
  useEffect(() => {
    if (!open || !st.timer) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [open, st.timer]);

  const upcoming = [...st.exams].sort((a, b) => a.date.localeCompare(b.date));
  const remaining = st.timer ? st.timer.endsAt - Date.now() : 0;
  const earned = BADGES.filter((b) => b.done(stats, st)).length;

  const askPlan = () => {
    const lines = upcoming.filter((e) => daysUntil(e.date) >= 0).map((e) => `- ${e.title}: ${niceDate(e.date)} (${daysUntil(e.date)} days left)`);
    if (lines.length === 0) return;
    onOpenChange(false);
    onAsk(`Here are my upcoming exams and deadlines:\n${lines.join("\n")}\n\nBuild me a realistic day-by-day revision plan that works backwards from these dates, with the hardest topics earlier and a rest day each week. Ask me the subjects, my weak topics and how many hours I can study each day before you start.`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={styles.content}>
        <div className={styles.head}>
          <DialogTitle>Study space</DialogTitle>
          <DialogDescription>Count down to your exams, focus without distractions and earn badges.</DialogDescription>
        </div>
        <div className={styles.tabs} role="tablist">
          {(
            [
              ["exams", "Exams"],
              ["focus", "Focus"],
              ["badges", `Badges ${earned}/${BADGES.length}`],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={`${styles.tab} ${tab === id ? styles.tabOn : ""}`} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className={styles.body}>
          {tab === "exams" && (
            <>
              <div className={styles.fields}>
                <Input placeholder="Exam or deadline (e.g. JAMB, Physics test)" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
                <input type="date" className={styles.date} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
                <Button
                  disabled={!title.trim() || !date}
                  onClick={() => {
                    study.addExam(title, date);
                    setTitle("");
                    setDate("");
                  }}
                >
                  Add countdown
                </Button>
              </div>
              {upcoming.length === 0 ? (
                <p className={styles.note}>No countdowns yet. Add your next exam or deadline and Smith will help you plan backwards from it.</p>
              ) : (
                <ul className={styles.list}>
                  {upcoming.map((e) => {
                    const d = daysUntil(e.date);
                    return (
                      <li key={e.id} className={styles.exam}>
                        <div style={{ minWidth: 0 }}>
                          <div className={styles.examName}>{e.title}</div>
                          <div className={styles.examDate}>{niceDate(e.date)}</div>
                        </div>
                        <div className={styles.row}>
                          <div className={`${styles.days} ${d >= 0 && d <= 7 ? styles.soon : ""}`}>
                            {d < 0 ? "Past" : d === 0 ? "Today" : d}
                            {d > 0 && <small>{d === 1 ? "day" : "days"}</small>}
                          </div>
                          <Button size="sm" variant="ghost" onClick={() => study.removeExam(e.id)} aria-label={`Remove ${e.title}`}>
                            ✕
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {upcoming.some((e) => daysUntil(e.date) >= 0) && <Button variant="outline" onClick={askPlan}>Make my revision plan with Smith</Button>}
            </>
          )}

          {tab === "focus" && (
            <>
              <p className={styles.mode}>{st.timer ? (st.timer.mode === "focus" ? "Focus time. Put the phone down." : "Break time. Stretch and drink water.") : "Choose a length and start."}</p>
              <div className={styles.clock} aria-live="off">{st.timer ? fmtClock(remaining) : "00:00"}</div>
              {st.timer ? (
                <Button variant="outline" onClick={() => study.stopTimer()}>Stop</Button>
              ) : (
                <div className={styles.presets}>
                  <Button onClick={() => study.startTimer("focus", 25)}>Focus 25 min</Button>
                  <Button variant="outline" onClick={() => study.startTimer("focus", 45)}>Focus 45 min</Button>
                  <Button variant="outline" onClick={() => study.startTimer("break", 5)}>Break 5 min</Button>
                </div>
              )}
              <p className={styles.note}>
                Today: {focusMinutesToday(st)} min focused · Total: {Math.round(focusMinutesTotal(st) / 6) / 10} hours. The timer keeps running if you close this window, and Smith rings and vibrates when it ends.
              </p>
            </>
          )}

          {tab === "badges" && (
            <div className={styles.badges}>
              {BADGES.map((b) => {
                const got = b.done(stats, st);
                return (
                  <div key={b.id} className={`${styles.badge} ${got ? "" : styles.badgeOff}`}>
                    <span className={styles.badgeEmoji} aria-hidden="true">{b.emoji}</span>
                    <span className={styles.badgeTitle}>{b.title}</span>
                    <span className={styles.badgeHint}>{got ? "Earned" : b.hint}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
