import { useEffect, useRef, useState } from "react";
import { Flame } from "lucide-react";
import { STREAK_GOALS } from "../helpers/useStreak";
import styles from "./StreakChip.module.css";

interface StreakChipProps {
  streak: number;
  best: number;
  today: number;
  goal: number;
  onSetGoal: (goal: number) => void;
}

export const StreakChip = ({ streak, best, today, goal, onSetGoal }: StreakChipProps) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const done = today >= goal;
  const pct = Math.min(100, Math.round((today / goal) * 100));

  return (
    <div className={styles.wrap} ref={ref}>
      <button
        type="button"
        className={`${styles.chip} ${streak > 0 ? styles.lit : ""}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Daily streak: ${streak} day${streak === 1 ? "" : "s"}. Today ${today} of ${goal}.`}
      >
        <Flame size={15} />
        <span>{streak}</span>
      </button>
      {open && (
        <div className={styles.pop} role="dialog" aria-label="Daily goal">
          <strong className={styles.head}>
            {streak > 0 ? `${streak}-day streak` : "Start your streak"}
          </strong>
          <p className={styles.sub}>
            {done ? "Goal reached today. Nice work." : `Ask Smith ${goal - today} more thing${goal - today === 1 ? "" : "s"} today to hit your goal.`}
          </p>
          <div className={styles.bar} aria-hidden="true">
            <i style={{ width: `${pct}%` }} />
          </div>
          <div className={styles.row}>
            <span>
              Today {Math.min(today, goal)}/{goal}
            </span>
            <span>Best {Math.max(best, streak)}</span>
          </div>
          <div className={styles.goals} role="group" aria-label="Daily goal size">
            {STREAK_GOALS.map((g) => (
              <button
                key={g}
                type="button"
                className={`${styles.goalBtn} ${g === goal ? styles.goalOn : ""}`}
                onClick={() => onSetGoal(g)}
              >
                {g} a day
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

